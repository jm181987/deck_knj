import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync,
  writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent } from '../src/agent.js';
import { MqttParser, packet, buildPublish, parsePublish } from '../src/mqtt.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'deck-connections-'));
const waitFor = async (fn, ms = 4000) => {
  const started = Date.now();
  while (Date.now() - started < ms) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
};
const assertNoSecrets = (body, secrets) => {
  const text = JSON.stringify(body);
  for (const secret of secrets) assert.ok(!text.includes(secret), `filtró ${secret}`);
};

function mockFetch(calls = []) {
  return async (url, opts = {}) => {
    const text = String(url);
    calls.push({ url: text, headers: opts.headers || {}, method: opts.method || 'GET' });
    const json = (data, status = 200) => ({
      ok: status >= 200 && status < 300,
      status,
      headers: { get: () => null },
      json: async () => data,
    });
    if (text.includes('slack.com/api/auth.test')) {
      return json({ ok: true, team: 'KNJ', user: 'jorge', user_id: 'U1' });
    }
    if (text.includes('slack.com/api/conversations.list')) {
      return json({ ok: true, channels: [{ id: 'C123', name: 'general' }] });
    }
    if (text.includes('slack.com/api/conversations.history')) {
      return json({ ok: true, messages: [] });
    }
    if (text.includes('/estado.json')) {
      return json({ bots: 3, leads: { nuevos: 2 }, token: 'no-debe-salir' });
    }
    if (text.endsWith('/models')) return json({ data: [{ id: 'modelo' }] });
    if (text.endsWith('/api/')) return json({ message: 'API running.' });
    return json({ ok: true });
  };
}

async function startAgent(opts = {}) {
  const dataDir = opts.dataDir || tmp();
  const agent = createAgent({ ...opts, dataDir });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  const call = async (path, { token, ...rest } = {}) => {
    const res = await fetch(base + path, {
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(rest.headers || {}),
      },
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const close = () => new Promise((r) => agent.server.close(r));
  return { agent, dataDir, base, call, close };
}

function startMockBroker() {
  const clients = new Set();
  const state = { connects: 0, received: [] };
  const server = net.createServer((socket) => {
    const parser = new MqttParser();
    clients.add(socket);
    socket.on('data', (chunk) => {
      for (const p of parser.push(chunk)) {
        if (p.type === 1) {
          state.connects += 1;
          socket.write(packet(2, 0, Buffer.from([0, 0])));
        } else if (p.type === 8) {
          const id = p.body.readUInt16BE(0);
          let off = 2;
          const codes = [];
          while (off < p.body.length) {
            const len = p.body.readUInt16BE(off);
            const topic = p.body.subarray(off + 2, off + 2 + len).toString();
            codes.push(1);
            off += 2 + len + 1;
            if (topic === 'casa/temp') {
              socket.write(buildPublish({
                topic, payload: '24.5', qos: 1, retain: true, packetId: 77,
              }));
            }
          }
          socket.write(packet(9, 0, Buffer.concat([
            Buffer.from([(id >> 8) & 0xff, id & 0xff]), Buffer.from(codes)])));
        } else if (p.type === 3) {
          const msg = parsePublish(p);
          state.received.push(msg);
          if (msg.qos === 1) {
            socket.write(packet(4, 0,
              Buffer.from([(msg.packetId >> 8) & 0xff, msg.packetId & 0xff])));
          }
        } else if (p.type === 12) {
          socket.write(packet(13, 0, Buffer.alloc(0)));
        } else if (p.type === 14) {
          socket.end();
        }
      }
    });
    socket.on('close', () => clients.delete(socket));
    socket.on('error', () => clients.delete(socket));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    server, clients, state, port: server.address().port,
    close: () => { for (const c of clients) c.destroy(); server.close(); },
  })));
}

test('conexiones: guardar/leer sin filtrar, 0600, secreto vacío conserva y clear borra', async () => {
  const calls = [];
  const a = await startAgent({ env: {}, connectionsFetch: mockFetch(calls) });
  const secrets = ['clave-ia-secreta', 'token-ha-secreto', 'xoxb-secreto',
    'token-knj-secreto', 'clave-candidata'];
  try {
    const initial = await a.call('/api/connections');
    assert.equal(initial.status, 200);
    assert.deepEqual(Object.keys(initial.body.connections),
      ['ai', 'homeAssistant', 'mqtt', 'slack', 'knj', 'webhooks', 'update', 'system']);
    assert.equal(initial.body.publicMode, false);
    assert.equal(initial.body.sources.ai.providers, 'defecto');
    assert.deepEqual(initial.body.envOverrides, []);

    const savedAi = await a.call('/api/connections/ai', {
      method: 'PUT',
      body: JSON.stringify({
        providers: [{
          id: 'principal', name: 'Principal',
          baseUrl: 'https://ai.example.test/v1', model: 'modelo-1',
          apiKey: secrets[0], monthlyTokenLimit: 100000,
          monthlyRequestLimit: 500, priceInputPer1M: 1.5,
          priceOutputPer1M: 2.5, currency: 'usd',
        }],
        ratePerMin: 7,
      }),
    });
    assert.equal(savedAi.status, 200);
    assert.equal(savedAi.body.saved, true);
    assert.equal(savedAi.body.test.ok, true);
    assert.equal(savedAi.body.connection.providers[0].hasApiKey, true);
    assert.equal(savedAi.body.connection.providers[0].currency, 'USD');
    assert.equal(savedAi.body.sources.ai.providers, 'panel');
    assert.equal(a.agent.ai.ratePerMin, 7);
    assert.equal(a.agent.ai.providers[0].apiKey, secrets[0]);
    assertNoSecrets(savedAi.body, secrets);
    if (process.platform !== 'win32') {
      assert.equal(statSync(join(a.dataDir, 'connections.json')).mode & 0o777, 0o600);
    }

    // Vacío conserva el secreto del panel y aplica el resto en caliente.
    const updatedAi = await a.call('/api/connections/ai', {
      method: 'PUT',
      body: JSON.stringify({
        providers: [{
          id: 'principal', name: 'Principal',
          baseUrl: 'https://ai.example.test/v1', model: 'modelo-2', apiKey: '',
        }],
      }),
    });
    assert.equal(updatedAi.body.test.ok, true);
    assert.equal(updatedAi.body.connection.providers[0].model, 'modelo-2');
    assert.equal(updatedAi.body.connection.ratePerMin, 7, 'omitido conserva panel');
    assert.equal(calls.at(-1).headers.Authorization, `Bearer ${secrets[0]}`);
    assertNoSecrets(updatedAi.body, secrets);

    // Probar candidato no guarda.
    const beforeTest = readFileSync(join(a.dataDir, 'connections.json'), 'utf8');
    const candidate = await a.call('/api/connections/ai/test', {
      method: 'POST',
      body: JSON.stringify({
        providers: [{
          id: 'candidato', name: 'Candidato',
          baseUrl: 'https://ai-candidate.example.test/v1', model: 'otro',
          apiKey: secrets[4],
        }],
      }),
    });
    assert.equal(candidate.body.ok, true);
    assert.equal(candidate.body.saved, false);
    assert.equal(candidate.body.connection.providers[0].id, 'candidato');
    assert.equal(readFileSync(join(a.dataDir, 'connections.json'), 'utf8'), beforeTest);
    assert.equal((await a.call('/api/connections')).body.connections.ai.providers[0].id,
      'principal');
    assertNoSecrets(candidate.body, secrets);

    for (const [section, body] of [
      ['homeAssistant', { url: 'http://ha.example.test:8123', token: secrets[1] }],
      ['slack', { token: secrets[2], channel: '#general' }],
      ['knj', { url: 'https://knj.example.test/estado.json', token: secrets[3] }],
    ]) {
      const saved = await a.call(`/api/connections/${section}`, {
        method: 'PUT', body: JSON.stringify(body),
      });
      assert.equal(saved.status, 200, section);
      assert.equal(saved.body.test.ok, true, section);
      assert.equal(saved.body.connection.hasToken, true, section);
      assert.equal(saved.body.sources[section].token, 'panel', section);
      assertNoSecrets(saved.body, secrets);
    }
    assert.equal(a.agent.ha.config.token, secrets[1]);
    assert.equal(a.agent.slack.config.token, secrets[2]);
    assert.equal(a.agent.knjStatus.config.token, secrets[3]);

    const webhooks = await a.call('/api/connections/webhooks', {
      method: 'PUT',
      body: JSON.stringify({ hosts: 'hooks.example.test, n8n.example.test:8443' }),
    });
    assert.equal(webhooks.body.test.ok, true);
    assert.deepEqual(a.agent.automation.webhookHosts,
      ['hooks.example.test', 'n8n.example.test:8443']);

    const cleared = await a.call('/api/connections/slack', {
      method: 'PUT', body: JSON.stringify({ clearToken: true }),
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.saved, true);
    assert.equal(cleared.body.test.ok, false);
    assert.equal(cleared.body.connection.hasToken, false);
    assert.equal(cleared.body.connection.channel, '#general');
    assert.equal(a.agent.slack.configured, false);
    assertNoSecrets(cleared.body, secrets);

    const read = await a.call('/api/connections');
    assertNoSecrets(read.body, secrets);
    assert.ok(!JSON.stringify(a.agent.log.list(50)).includes(secrets[0]));
  } finally {
    await a.close();
  }
});

test('conexiones: validación exacta devuelve 400 errors[] y no guarda', async () => {
  const a = await startAgent({ env: {}, connectionsFetch: mockFetch() });
  try {
    const ok = await a.call('/api/connections/webhooks', {
      method: 'PUT', body: JSON.stringify({ hosts: ['hooks.example.test'] }),
    });
    assert.equal(ok.status, 200);
    const before = readFileSync(join(a.dataDir, 'connections.json'), 'utf8');
    const invalid = [
      ['ai', { providers: [{ id: 'x', name: 'X', baseUrl: 'ftp://x.test' }] }],
      ['ai', { providers: [
        { id: 'x', name: 'X', baseUrl: 'https://x.test' },
        { id: 'x', name: 'Y', baseUrl: 'https://y.test' }] }],
      ['ai', { ratePerMin: 0 }],
      ['ai', { providers: [{ id: 'x', name: 'X', currency: 'US' }] }],
      ['homeAssistant', { url: 'http://user:pass@ha.test:8123', token: 'x' }],
      ['homeAssistant', { url: 'http://ha.test:8123?token=x' }],
      ['homeAssistant', { token: 'nuevo', clearToken: true }],
      ['mqtt', { url: 'http://broker.test:1883' }],
      ['mqtt', { url: 'mqtt://broker.test:0' }],
      ['homeAssistant', { url: 'http://a..b:8123' }],
      ['mqtt', { url: 'mqtt://broker.test:1883/ruta' }],
      ['mqtt', { topics: ['casa/#/temp'] }],
      ['mqtt', { topics: ['casa/te+mp'] }],
      ['mqtt', { clientId: 'con espacios' }],
      ['slack', { channel: 'canal con espacios' }],
      ['knj', { url: 'https://knj.test/estado.json?token=no-debe-salir' }],
      ['webhooks', { hosts: ['https://hooks.test/path'] }],
      ['webhooks', { hosts: ['hooks.test:99999'] }],
      ['webhooks', { hosts: ['mal host'] }],
      ['update', { enabled: 'quizas' }],
      ['update', { intervalHours: 0 }],
      ['update', { intervalHours: 169 }],
      ['system', { demo: 'quizas' }],
      ['system', { dirs: { claude: 'relativa/claude' } }],
      ['system', { dirs: { otra: '/tmp/otra' } }],
      ['slack', { campoInventado: true }],
    ];
    for (const [section, body] of invalid) {
      const result = await a.call(`/api/connections/${section}`, {
        method: 'PUT', body: JSON.stringify(body),
      });
      assert.equal(result.status, 400, `${section} ${JSON.stringify(body)}`);
      assert.ok(Array.isArray(result.body.errors) && result.body.errors.length,
        `${section} errors[]`);
      assert.ok(!JSON.stringify(result.body).includes('no-debe-salir'));
    }
    const arrayBody = await a.call('/api/connections/ai', {
      method: 'PUT', body: '[]',
    });
    assert.equal(arrayBody.status, 400);
    assert.ok(arrayBody.body.errors.length);
    assert.equal(readFileSync(join(a.dataDir, 'connections.json'), 'utf8'), before);
    assert.deepEqual(a.agent.automation.webhookHosts, ['hooks.example.test']);
  } finally {
    await a.close();
  }
});

test('conexiones MQTT: test sin guardar, guardar una conexión y borrar', async () => {
  const broker = await startMockBroker();
  const a = await startAgent({ env: {}, mqttTestTimeoutMs: 2000 });
  const password = 'clave-mqtt-secreta';
  try {
    const candidate = {
      url: `mqtt://127.0.0.1:${broker.port}`,
      username: 'deck', password, clientId: 'deck-panel',
      topics: ['casa/temp'],
    };
    const probe = await a.call('/api/connections/mqtt/test', {
      method: 'POST', body: JSON.stringify(candidate),
    });
    assert.equal(probe.status, 200);
    assert.equal(probe.body.ok, true);
    assert.equal(probe.body.saved, false);
    assert.equal(probe.body.test.connected, true);
    assert.equal(a.agent.mqtt.config, null, 'probar no aplica');
    assert.equal(existsSync(join(a.dataDir, 'connections.json')), false);
    assert.ok(await waitFor(() => broker.clients.size === 0), 'probe se cierra');
    assertNoSecrets(probe.body, [password]);

    const saved = await a.call('/api/connections/mqtt', {
      method: 'PUT', body: JSON.stringify(candidate),
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.test.ok, true);
    assert.equal(saved.body.connection.connected, true);
    assert.equal(saved.body.connection.hasPassword, true);
    assert.ok(await waitFor(() => broker.clients.size === 1));
    assert.ok(await waitFor(() => a.agent.mqtt.value('casa/temp')?.payload === '24.5'));
    assertNoSecrets(saved.body, [password]);

    const changed = await a.call('/api/connections/mqtt', {
      method: 'PUT',
      body: JSON.stringify({ clientId: 'deck-panel-2', topics: 'casa/luz' }),
    });
    assert.equal(changed.body.test.ok, true);
    assert.equal(changed.body.connection.clientId, 'deck-panel-2');
    assert.deepEqual(changed.body.status.subscriptions, ['casa/luz']);
    assert.ok(await waitFor(() => broker.clients.size === 1),
      'setConfig deja una sola conexión');
    assertNoSecrets(changed.body, [password]);

    const deleted = await a.call('/api/connections/mqtt', { method: 'DELETE' });
    assert.equal(deleted.body.deleted, true);
    assert.equal(deleted.body.connection.configured, false);
    assert.equal(deleted.body.connection.connected, false);
    assert.ok(await waitFor(() => broker.clients.size === 0));
  } finally {
    await a.close();
    broker.close();
  }
});

test('conexiones: entorno gana al panel y borrar vuelve al entorno; legacy es respaldo', async () => {
  const dataDir = tmp();
  writeFileSync(join(dataDir, 'config.json'), JSON.stringify({
    ai: {
      providers: [{
        id: 'legacy', name: 'Legacy',
        baseUrl: 'https://legacy-ai.example.test/v1', model: 'legacy-model',
        apiKey: 'clave-legacy-secreta',
      }],
      ratePerMin: 3,
    },
    homeAssistant: { url: 'http://ha-legacy.example.test:8123', token: 'token-legacy' },
    webhookHosts: ['legacy.example.test'],
    system: { demo: false, dirs: { claude: '/legacy/claude' } },
  }));
  const calls = [];
  const env = {
    DECK_AI_API_KEY: 'clave-env-secreta',
    DECK_AI_BASE_URL: 'https://ai-env.example.test/v1',
    DECK_AI_MODEL: 'modelo-env',
    DECK_AI_RATE_PER_MIN: '9',
    DECK_HA_URL: 'http://ha-env.example.test:8123',
    DECK_HA_TOKEN: 'token-env-secreto',
    DECK_WEBHOOK_HOSTS: 'env.example.test',
    DECK_DEMO: '1',
    DECK_CLAUDE_DIR: '/env/claude',
  };
  const secrets = ['clave-env-secreta', 'token-env-secreto',
    'clave-panel-secreta', 'token-panel-secreto', 'clave-legacy-secreta'];
  const a = await startAgent({ dataDir, env, connectionsFetch: mockFetch(calls) });
  try {
    const read = await a.call('/api/connections');
    assert.equal(read.body.connections.ai.providers[0].model, 'modelo-env');
    assert.equal(read.body.connections.ai.ratePerMin, 9);
    assert.equal(read.body.connections.homeAssistant.url, env.DECK_HA_URL);
    assert.deepEqual(read.body.connections.webhooks.hosts, ['env.example.test']);
    assert.equal(read.body.connections.system.demo, true);
    assert.equal(read.body.connections.system.dirs.claude, '/env/claude');
    assert.equal(read.body.sources.ai.providers, 'entorno');
    assert.equal(read.body.sources.homeAssistant.token, 'entorno');
    assert.equal(read.body.sources.system.dirs.claude, 'entorno');
    for (const name of ['DECK_AI_API_KEY', 'DECK_AI_RATE_PER_MIN', 'DECK_HA_URL',
      'DECK_HA_TOKEN', 'DECK_WEBHOOK_HOSTS', 'DECK_DEMO', 'DECK_CLAUDE_DIR']) {
      assert.ok(read.body.envOverrides.includes(name), name);
    }
    assertNoSecrets(read.body, secrets);

    const savedPanel = await a.call('/api/connections/homeAssistant', {
      method: 'PUT',
      body: JSON.stringify({
        url: 'http://ha-panel.example.test:8123', token: 'token-panel-secreto',
      }),
    });
    assert.equal(savedPanel.body.saved, true);
    assert.equal(savedPanel.body.connection.url, env.DECK_HA_URL,
      'el entorno sigue ganando tras guardar panel');
    assert.equal(savedPanel.body.sources.homeAssistant.url, 'entorno');
    assert.equal(calls.at(-1).url, `${env.DECK_HA_URL}/api/`);
    assert.equal(calls.at(-1).headers.Authorization, 'Bearer token-env-secreto');
    assertNoSecrets(savedPanel.body, secrets);

    const savedAi = await a.call('/api/connections/ai', {
      method: 'PUT',
      body: JSON.stringify({
        providers: [{
          id: 'panel', name: 'Panel',
          baseUrl: 'https://ai-panel.example.test/v1', model: 'panel',
          apiKey: 'clave-panel-secreta',
        }],
        ratePerMin: 2,
      }),
    });
    assert.equal(savedAi.body.connection.providers[0].model, 'modelo-env');
    assert.equal(savedAi.body.connection.ratePerMin, 9);
    assertNoSecrets(savedAi.body, secrets);

    const savedSystem = await a.call('/api/connections/system', {
      method: 'PUT', body: JSON.stringify({ demo: false }),
    });
    assert.equal(savedSystem.body.connection.demo, true, 'DECK_DEMO gana');
    assert.equal((await a.call('/api/health')).body.demo, true);

    for (const section of ['homeAssistant', 'ai', 'system']) {
      const deleted = await a.call(`/api/connections/${section}`, { method: 'DELETE' });
      assert.equal(deleted.body.deleted, true, section);
      assertNoSecrets(deleted.body, secrets);
    }
    const afterDelete = await a.call('/api/connections');
    assert.equal(afterDelete.body.connections.homeAssistant.url, env.DECK_HA_URL);
    assert.equal(afterDelete.body.connections.ai.providers[0].model, 'modelo-env');
    assert.equal(afterDelete.body.sources.homeAssistant.url, 'entorno');
  } finally {
    await a.close();
  }

  // Sin entorno y sin panel: vuelve al legacy de config.json.
  const b = await startAgent({ dataDir, env: {}, connectionsFetch: mockFetch() });
  try {
    const read = await b.call('/api/connections');
    assert.equal(read.body.connections.ai.providers[0].id, 'legacy');
    assert.equal(read.body.connections.ai.ratePerMin, 3);
    assert.equal(read.body.connections.homeAssistant.url,
      'http://ha-legacy.example.test:8123');
    assert.deepEqual(read.body.connections.webhooks.hosts, ['legacy.example.test']);
    assert.equal(read.body.connections.system.dirs.claude, '/legacy/claude');
    assert.equal(read.body.sources.ai.providers, 'config');
    assert.equal(read.body.sources.homeAssistant.url, 'config');
    assert.equal(read.body.sources.webhooks.hosts, 'config');
    assertNoSecrets(read.body, secrets);
  } finally {
    await b.close();
  }
});

test('conexiones: público sin admin y dispositivo reciben 403', async () => {
  const pub = await startAgent({
    env: {}, publicMode: true, adminToken: 'token-admin-conexiones-123',
    connectionsFetch: mockFetch(),
  });
  try {
    for (const [path, opts] of [
      ['/api/connections', {}],
      ['/api/connections/webhooks', { method: 'PUT', body: '{"hosts":[]}' }],
      ['/api/connections/slack/test', { method: 'POST', body: '{}' }],
      ['/api/connections/slack', { method: 'DELETE' }],
    ]) {
      assert.equal((await pub.call(path, opts)).status, 403, path);
    }
    const pair = await pub.call('/api/pair', {
      method: 'POST',
      body: JSON.stringify({ code: pub.agent.auth.pairCode, name: 'Teléfono' }),
    });
    assert.equal(pair.status, 200);
    assert.equal((await pub.call('/api/connections',
      { token: pair.body.token })).status, 403);
    assert.equal((await pub.call('/api/connections/webhooks', {
      method: 'PUT', token: pair.body.token, body: '{"hosts":[]}',
    })).status, 403);
    const admin = await pub.call('/api/connections',
      { token: 'token-admin-conexiones-123' });
    assert.equal(admin.status, 200);
    assert.equal(admin.body.publicMode, true);
  } finally {
    await pub.close();
  }

  // En local, un token de dispositivo no hereda admin por loopback.
  const local = await startAgent({ env: {}, connectionsFetch: mockFetch() });
  try {
    const pair = await local.call('/api/pair', {
      method: 'POST',
      body: JSON.stringify({ code: local.agent.auth.pairCode, name: 'Teléfono' }),
    });
    assert.equal((await local.call('/api/connections',
      { token: pair.body.token })).status, 403);
    assert.equal((await local.call('/api/connections')).status, 200);
  } finally {
    await local.close();
  }
});

test('conexiones update/system: aplicar en caliente demo, mDNS, dirs y checker', async () => {
  const root = tmp();
  const dirs = {
    claude: join(root, 'claude'), codex: join(root, 'codex'),
    opencode: join(root, 'opencode'), cursor: join(root, 'cursor'),
  };
  mkdirSync(dirs.claude, { recursive: true });
  writeFileSync(join(dirs.claude, 'sesion.jsonl'), '{}\n');
  let updateCalls = 0;
  const updateFetch = async () => {
    updateCalls += 1;
    return {
      ok: true, status: 200, headers: { get: () => null },
      json: async () => ({
        tag_name: 'v0.22.0',
        html_url: 'https://github.com/jm181987/deck_knj/releases/tag/v0.22.0',
        assets: [],
      }),
    };
  };
  const mdnsState = { starts: 0, stops: 0 };
  const mdnsImpl = () => {
    mdnsState.starts += 1;
    return {
      host: 'deck.local', service: '_deck-knj._tcp.local',
      stop: () => { mdnsState.stops += 1; },
    };
  };
  const a = await startAgent({ env: {}, updateFetch, mdnsImpl });
  try {
    const savedUpdate = await a.call('/api/connections/update', {
      method: 'PUT', body: JSON.stringify({ enabled: true, intervalHours: 2 }),
    });
    assert.equal(savedUpdate.body.test.ok, true);
    assert.equal(savedUpdate.body.status.enabled, true);
    assert.equal(savedUpdate.body.status.intervalHours, 2);
    assert.equal(savedUpdate.body.status.running, true);
    assert.ok(await waitFor(() => updateCalls >= 1));

    const probeUpdate = await a.call('/api/connections/update/test', {
      method: 'POST', body: JSON.stringify({ enabled: true, intervalHours: 3 }),
    });
    assert.equal(probeUpdate.body.ok, true);
    assert.equal(probeUpdate.body.saved, false);
    assert.equal(probeUpdate.body.test.latest, '0.22.0');
    assert.equal(a.agent.updateChecker.intervalMs, 2 * 3600_000,
      'probar no cambia el intervalo aplicado');

    const disabled = await a.call('/api/connections/update', {
      method: 'PUT', body: JSON.stringify({ enabled: false }),
    });
    assert.equal(disabled.body.status.running, false);
    assert.equal(a.agent.updateChecker.timer, null);

    const savedSystem = await a.call('/api/connections/system', {
      method: 'PUT',
      body: JSON.stringify({ demo: true, mdns: true, dirs }),
    });
    assert.equal(savedSystem.body.test.ok, true);
    assert.equal(savedSystem.body.status.mdnsActive, true);
    assert.equal(mdnsState.starts, 1);
    assert.equal((await a.call('/api/health')).body.demo, true);
    assert.equal((await a.call('/api/config')).body.demo, true);
    assert.equal((await a.call('/api/stats')).body.demo, true);
    const action = await a.call('/api/actions/abrir-knj', {
      method: 'POST', body: '{}',
    });
    assert.equal(action.status, 403, 'demo bloquea acciones reales');
    const sessions = await a.call('/api/ai/local-sessions');
    const claude = sessions.body.localAi.tools.find((t) => t.id === 'claude-code');
    assert.equal(claude.found, true);
    assert.equal(claude.count, 1);

    const off = await a.call('/api/connections/system', {
      method: 'PUT', body: JSON.stringify({ demo: false, mdns: false }),
    });
    assert.equal(off.body.status.mdnsActive, false);
    assert.equal(mdnsState.stops, 1);
    assert.equal(off.body.connection.dirs.claude, dirs.claude,
      'dirs omitidas se conservan');
    assert.equal((await a.call('/api/health')).body.demo, false);

    const probeSystem = await a.call('/api/connections/system/test', {
      method: 'POST',
      body: JSON.stringify({ demo: true, mdns: true, dirs }),
    });
    assert.equal(probeSystem.body.ok, true);
    assert.equal(probeSystem.body.saved, false);
    assert.equal((await a.call('/api/health')).body.demo, false,
      'probar system no aplica demo');
    assert.equal(mdnsState.starts, 1, 'probar system no arranca mDNS');

    const deleted = await a.call('/api/connections/system', { method: 'DELETE' });
    assert.equal(deleted.body.deleted, true);
    assert.equal(deleted.body.connection.demo, false);
    assert.equal(deleted.body.connection.mdns, true, 'vuelve al defecto local');
    assert.equal(deleted.body.status.mdnsActive, true);
    assert.equal(mdnsState.starts, 2);
  } finally {
    await a.close();
  }
  assert.equal(mdnsState.stops, 2, 'cerrar el servidor para mDNS');
});

test('conexiones: vista GET se puede reenviar y backup restaura en caliente', async () => {
  const root = tmp();
  const dirs = {
    claude: join(root, 'claude'), codex: join(root, 'codex'),
    opencode: join(root, 'opencode'), cursor: join(root, 'cursor'),
  };
  const a = await startAgent({
    env: {},
    connectionsFetch: mockFetch(),
    updateFetch: async () => ({
      ok: true, status: 200, headers: { get: () => null },
      json: async () => ({ tag_name: 'v0.22.0', assets: [] }),
    }),
    mdnsImpl: () => ({ host: 'deck.local', service: '_deck-knj._tcp.local', stop() {} }),
  });
  try {
    await a.call('/api/connections/ai', {
      method: 'PUT',
      body: JSON.stringify({ providers: [{
        id: 'principal', name: 'Principal',
        baseUrl: 'https://ai.example.test/v1', model: 'modelo',
        apiKey: 'clave-roundtrip',
      }] }),
    });
    await a.call('/api/connections/slack', {
      method: 'PUT',
      body: JSON.stringify({ token: 'xoxb-roundtrip', channel: '#general' }),
    });
    await a.call('/api/connections/system', {
      method: 'PUT', body: JSON.stringify({ demo: false, mdns: false, dirs }),
    });
    const read = await a.call('/api/connections');
    for (const section of ['ai', 'homeAssistant', 'mqtt', 'slack', 'knj',
      'webhooks', 'update', 'system']) {
      const roundtrip = await a.call(`/api/connections/${section}`, {
        method: 'PUT', body: JSON.stringify(read.body.connections[section]),
      });
      assert.equal(roundtrip.status, 200, `${section}: ${JSON.stringify(roundtrip.body.errors)}`);
      assertNoSecrets(roundtrip.body, ['clave-roundtrip', 'xoxb-roundtrip']);
    }
    assert.equal(a.agent.ai.providers[0].apiKey, 'clave-roundtrip');
    assert.equal(a.agent.slack.config.token, 'xoxb-roundtrip');

    const backup = await a.call('/api/backup', {
      method: 'POST', body: JSON.stringify({ reason: 'conexiones' }),
    });
    assert.equal(backup.status, 200);
    assert.ok(backup.body.backup.files.includes('connections.json'));
    await a.call('/api/connections/slack', {
      method: 'PUT', body: JSON.stringify({ clearToken: true, channel: '#otro' }),
    });
    assert.equal(a.agent.slack.configured, false);
    const restored = await a.call('/api/backup/restore', {
      method: 'POST', body: JSON.stringify({ id: backup.body.backup.id }),
    });
    assert.equal(restored.status, 200);
    assert.ok(restored.body.restored.includes('connections.json'));
    const after = await a.call('/api/connections');
    assert.equal(after.body.connections.slack.channel, '#general');
    assert.equal(after.body.connections.slack.hasToken, true);
    assert.equal(a.agent.slack.config.token, 'xoxb-roundtrip');
    assertNoSecrets(after.body, ['clave-roundtrip', 'xoxb-roundtrip']);
  } finally {
    await a.close();
  }
});
