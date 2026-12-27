import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent } from '../src/agent.js';
import {
  ObsClient, loadObsConfig, normalizeObsSettings, obsAuth,
  encodeFrame, FrameParser,
} from '../src/obs.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'deck-obs-'));
const PASSWORD = 'clave-obs-secreta';

function startObsMock({ password = PASSWORD, scene = 'Inicio' } = {}) {
  const salt = 'salt', challenge = 'challenge';
  const state = { scene, identifies: 0 };
  const server = createServer((socket) => {
    let head = Buffer.alloc(0), upgraded = false;
    const parser = new FrameParser();
    const send = (obj) => socket.write(encodeFrame(JSON.stringify(obj), { mask: false }));
    socket.on('data', (chunk) => {
      if (!upgraded) {
        head = Buffer.concat([head, chunk]);
        const idx = head.indexOf('\r\n\r\n');
        if (idx === -1) return;
        const key = head.subarray(0, idx).toString('utf8')
          .match(/Sec-WebSocket-Key:\s*(\S+)/i)?.[1];
        const accept = createHash('sha1')
          .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
        socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n'
          + `Connection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n`
          + 'Sec-WebSocket-Protocol: obswebsocket.json\r\n\r\n');
        upgraded = true;
        send({ op: 0, d: { obsWebSocketVersion: '5.5.2', rpcVersion: 1,
          ...(password ? { authentication: { salt, challenge } } : {}) } });
        chunk = head.subarray(idx + 4);
        if (!chunk.length) return;
      }
      for (const msg of parser.push(chunk)) {
        if (msg.type !== 'text') continue;
        const { op, d } = JSON.parse(msg.text);
        if (op === 1) {
          if (password) assert.equal(d.authentication, obsAuth(password, salt, challenge));
          state.identifies += 1;
          send({ op: 2, d: { negotiatedRpcVersion: 1 } });
        } else if (op === 6) {
          const reply = (responseData) => send({ op: 7, d: {
            requestType: d.requestType, requestId: d.requestId,
            requestStatus: { result: true, code: 100 }, responseData } });
          if (d.requestType === 'GetVersion') {
            reply({ obsVersion: '31.0.0', obsWebSocketVersion: '5.5.2' });
          } else if (d.requestType === 'GetSceneList') {
            reply({ currentProgramSceneName: state.scene,
              scenes: [{ sceneName: state.scene }, { sceneName: 'Juego' }] });
          } else if (d.requestType === 'GetRecordStatus') reply({ outputActive: false });
          else if (d.requestType === 'GetStreamStatus') reply({ outputActive: false });
          else if (d.requestType === 'GetInputList') reply({ inputs: [] });
          else reply({});
        }
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    server, state, port: server.address().port,
    url: `ws://127.0.0.1:${server.address().port}`,
  })));
}

async function startAgent(opts = {}) {
  const dataDir = opts.dataDir || tmp();
  const agent = createAgent({ ...opts, dataDir });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  const call = async (path, { token, ...rest } = {}) => {
    const res = await fetch(base + path, { ...rest, headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    } });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { agent, dataDir, call, close: () => agent.server.close() };
}

test('OBS config: validación host/puerto y URL pegada', () => {
  assert.equal(normalizeObsSettings({ host: '192.168.1.10' }).settings.port, 4455);
  assert.deepEqual(normalizeObsSettings({ host: 'ws://obs.local:4456' }).settings,
    { host: 'obs.local', port: 4456, tls: false, password: null });
  assert.equal(normalizeObsSettings({ host: 'wss://obs.local' }).settings.tls, true);
  for (const bad of [{ host: 'con espacios' }, { host: 'a/b' }, { host: '999.1.1.1' },
    { host: 'ok.local', port: 0 }, { host: 'ok.local', port: 70000 },
    { host: 'ok.local', port: 'abc' }]) {
    assert.equal(normalizeObsSettings(bad).ok, false, JSON.stringify(bad));
  }
  // password undefined conserva, '' borra.
  assert.equal(normalizeObsSettings({ host: 'x.local' },
    { existingPassword: 'guardada' }).settings.password, 'guardada');
  assert.equal(normalizeObsSettings({ host: 'x.local', password: '' },
    { existingPassword: 'guardada' }).settings.password, null);
});

test('OBS config: probar sin guardar, guardar reconecta y no filtra clave', async () => {
  const mock = await startObsMock();
  const a = await startAgent();
  try {
    const before = await a.call('/api/obs/config');
    assert.equal(before.body.obs.configured, false);
    assert.match(before.body.obs.error, /editor → OBS/);

    const probe = await a.call('/api/obs/config/test', { method: 'POST',
      body: JSON.stringify({ host: '127.0.0.1', port: mock.port, password: PASSWORD }) });
    assert.equal(probe.status, 200);
    assert.equal(probe.body.connected, true);
    assert.equal(probe.body.currentScene, 'Inicio');
    assert.ok(!JSON.stringify(probe.body).includes(PASSWORD));
    assert.equal(existsSync(join(a.dataDir, 'obs.json')), false, 'probar no guarda');

    const saved = await a.call('/api/obs/config', { method: 'PUT',
      body: JSON.stringify({ host: '127.0.0.1', port: mock.port, password: PASSWORD }) });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.saved, true);
    assert.equal(saved.body.connected, true);
    assert.equal(saved.body.obs.hasPassword, true);
    assert.ok(!JSON.stringify(saved.body).includes(PASSWORD));
    if (process.platform !== 'win32') {
      assert.equal(statSync(join(a.dataDir, 'obs.json')).mode & 0o777, 0o600);
    }
    // Reconexión sin reiniciar: el estado ya usa la config guardada.
    const state = await a.call('/api/obs/state');
    assert.equal(state.body.obs.ok, true);
    assert.equal(state.body.obs.currentScene, 'Inicio');
    assert.equal(state.body.obs.connected, true);
    assert.ok(!JSON.stringify(state.body).includes(PASSWORD));

    // Guardar sin password conserva la guardada.
    const again = await a.call('/api/obs/config', { method: 'PUT',
      body: JSON.stringify({ host: '127.0.0.1', port: mock.port }) });
    assert.equal(again.body.connected, true);
    assert.equal(again.body.obs.hasPassword, true);

    const invalid = await a.call('/api/obs/config', { method: 'PUT',
      body: JSON.stringify({ host: 'mal host', port: 99999 }) });
    assert.equal(invalid.status, 400);
    assert.ok(invalid.body.errors.length >= 2);
  } finally { a.close(); mock.server.close(); }

  // Reinicio del agente con el mismo data dir: lee la config guardada.
  const b = await startAgent({ dataDir: a.dataDir });
  try {
    const cfg = await b.call('/api/obs/config');
    assert.equal(cfg.body.obs.configured, true);
    assert.equal(cfg.body.obs.source, 'panel');
    assert.equal(cfg.body.obs.hasPassword, true);
    assert.ok(!JSON.stringify(cfg.body).includes(PASSWORD));
  } finally { b.close(); }
});

test('OBS config: entorno como respaldo y guardada manda', async () => {
  const mock = await startObsMock();
  try {
    const envOnly = loadObsConfig(
      { DECK_OBS_URL: mock.url, DECK_OBS_PASSWORD: PASSWORD }, null, null);
    assert.equal(envOnly.source, 'entorno');
    const envClient = new ObsClient(envOnly);
    assert.equal((await envClient.probe()).currentScene, 'Inicio');
    envClient.close();
    const savedWins = loadObsConfig(
      { DECK_OBS_URL: 'ws://10.0.0.9:4455', DECK_OBS_PASSWORD: 'otra' }, null,
      { host: '127.0.0.1', port: mock.port, tls: false, password: PASSWORD });
    assert.equal(savedWins.source, 'panel');
    assert.equal(savedWins.port, mock.port);
  } finally { mock.server.close(); }
});

test('OBS config: público exige admin y dispositivo no puede cambiarla', async () => {
  const mock = await startObsMock();
  const pub = await startAgent({ publicMode: true, adminToken: 'token-admin-obs' });
  try {
    const body = JSON.stringify({ host: '127.0.0.1', port: mock.port, password: PASSWORD });
    assert.equal((await pub.call('/api/obs/config')).status, 401);
    assert.equal((await pub.call('/api/obs/config', { method: 'PUT', body })).status, 401);
    assert.equal((await pub.call('/api/obs/config/test', { method: 'POST', body })).status, 401);
    const pair = await pub.call('/api/pair', { method: 'POST',
      body: JSON.stringify({ code: pub.agent.auth.pairCode, name: 'Teléfono' }) });
    assert.equal((await pub.call('/api/obs/config',
      { method: 'PUT', body, token: pair.body.token })).status, 401);
    const ok = await pub.call('/api/obs/config',
      { method: 'PUT', body, token: 'token-admin-obs' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.connected, true);
    assert.ok(!JSON.stringify(ok.body).includes(PASSWORD));
  } finally { pub.close(); mock.server.close(); }
});

test('OBS editor: sección visible con guardar/probar y ayuda obs-websocket', () => {
  const html = readFileSync('public/editor.html', 'utf8');
  for (const needle of ['obs-box', 'id="obs-host"', 'id="obs-port"', 'value="4455"',
    'id="obs-password" type="password"', 'id="obs-tls"', 'id="obs-save"',
    'id="obs-test"', 'Herramientas → Ajustes de obs-websocket']) {
    assert.ok(html.includes(needle), needle);
  }
  const editor = readFileSync('public/js/editor.js', 'utf8');
  assert.match(editor, /\/api\/obs\/config\/test/);
  assert.match(editor, /loadObsConfig/);
  const widgets = readFileSync('public/js/widgets.js', 'utf8');
  assert.match(widgets, /configuralo en el editor → OBS/);
});
