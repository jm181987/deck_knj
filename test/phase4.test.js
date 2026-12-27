import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { AiStore, loadProviders, providerView } from '../src/ai.js';
import { createAgent } from '../src/agent.js';
import { WIDGETS, WIDGET_CATEGORIES } from '../src/widgets.js';
import { TEMPLATES, TEMPLATE_META } from '../src/config.js';

const SECRET = 'sk-test-secreta-no-debe-salir';

// Proveedor mock OpenAI-compatible local.
let mock, mockBase, mockMode = 'ok';
before(async () => {
  mock = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'mock-1' }] }));
      const parsed = JSON.parse(body || '{}');
      const last = parsed.messages?.at(-1)?.content || '';
      if (mockMode === 'tool' || last.includes('proponé')) {
        return res.end(JSON.stringify({
          choices: [{ message: { content: 'Te propongo abrir KNJ.',
            tool_calls: [{ id: 'c1', type: 'function', function: {
              name: 'deck_propose_action',
              arguments: JSON.stringify({ kind: 'open_url', label: 'Abrir tuweb.knjpro.site', url: 'https://tuweb.knjpro.site' }),
            } }] } }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }));
      }
      res.end(JSON.stringify({
        choices: [{ message: { content: `Respuesta mock a: ${last}` } }],
        usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      }));
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  mockBase = `http://127.0.0.1:${mock.address().port}/v1`;
});
after(() => mock.close());

const makeStore = (env = {}) => new AiStore(mkdtempSync(join(tmpdir(), 'deck-ai-')), {
  providers: loadProviders({
    DECK_AI_API_KEY: SECRET, DECK_AI_BASE_URL: mockBase, DECK_AI_MODEL: 'mock-1',
    ...env,
  }),
});

test('catálogo v0.7: categoría IA con 6 widgets + KNJ IA, plantilla IA', () => {
  assert.ok(WIDGET_CATEGORIES.includes('IA'));
  assert.equal(WIDGETS.filter((w) => w.category === 'IA').length, 6);
  assert.ok(WIDGETS.some((w) => w.id === 'knj-ai-status'));
  assert.equal(WIDGETS.length, 105);
  assert.ok(TEMPLATES.ia().widgets.every((w) => WIDGETS.some((r) => r.id === w.type)));
  assert.ok(TEMPLATE_META.some((t) => t.id === 'ia'));
});

test('proveedores: clave desde entorno, vista pública sin clave', () => {
  const providers = loadProviders({
    DECK_AI_API_KEY: SECRET, DECK_AI_BASE_URL: mockBase, DECK_AI_MODEL: 'mock-1',
    DECK_AI_PROVIDERS_JSON: JSON.stringify([
      { id: 'extra', name: 'Extra', baseUrl: mockBase, model: 'mock-2', apiKeyEnv: 'EXTRA_KEY' },
    ]),
    EXTRA_KEY: 'otra-clave',
  });
  assert.equal(providers.length, 2);
  const views = JSON.stringify(providers.map(providerView));
  assert.ok(!views.includes(SECRET) && !views.includes('otra-clave'));
  assert.ok(providers.every((p) => providerView(p).configured));
});

test('sin clave: estado honesto en chat, health y providers', async () => {
  const store = new AiStore(mkdtempSync(join(tmpdir(), 'deck-ai-')), { providers: [] });
  const chat = await store.chat({ message: 'hola' });
  assert.equal(chat.ok, false);
  assert.equal(chat.code, 'sin-clave');
  assert.match(chat.error, /DECK_AI_API_KEY/);
  const noKey = new AiStore(mkdtempSync(join(tmpdir(), 'deck-ai-')), {
    providers: loadProviders({ DECK_AI_BASE_URL: mockBase, DECK_AI_MODEL: 'mock-1' }),
  });
  const health = await noKey.health();
  assert.equal(health[0].configured, false);
  assert.equal(health[0].code, 'sin-clave');
});

test('chat mock: respuesta, sesión guardada, uso y costo solo con precios', async () => {
  const store = makeStore();
  const r = await store.chat({ message: 'hola IA' });
  assert.equal(r.ok, true);
  assert.match(r.reply, /Respuesta mock a: hola IA/);
  assert.equal(r.model, 'mock-1');
  const sessions = store.sessionsView();
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].messages, 2);
  const usage = store.usageSummary({ providerId: 'principal' });
  assert.equal(usage.totalTokens, 150);
  assert.equal(usage.requests, 1);
  assert.equal(usage.cost, null); // sin precios cargados no se inventa
  const priced = store.usageSummary({ providerId: 'principal',
    priceInputPer1M: 2, priceOutputPer1M: 10 });
  assert.equal(priced.cost.amount, 0.0007);
  // Continuar la sesión y borrarla
  const r2 = await store.chat({ message: 'seguimos', sessionId: r.sessionId });
  assert.equal(r2.sessionId, r.sessionId);
  assert.equal(store.getSession(r.sessionId).messages.length, 4);
  assert.equal(store.renameSession(r.sessionId, 'Mi sesión'), true);
  assert.equal(store.deleteSession(r.sessionId), true);
  assert.equal(store.sessionsView().length, 0);
});

test('cuotas: aviso 80%, bloqueo al 100%, historial diario', async () => {
  const store = makeStore();
  await store.chat({ message: 'uno', monthlyTokenLimit: 1000 });
  let usage = store.usageSummary({ providerId: 'principal', monthlyTokenLimit: 180 });
  assert.equal(usage.level, 'warn'); // 150/180 = 83%
  assert.equal(usage.tokenPct, 83);
  const blocked = await store.chat({ message: 'dos', monthlyTokenLimit: 150 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'cuota');
  usage = store.usageSummary({ providerId: 'principal', monthlyTokenLimit: 150 });
  assert.equal(usage.level, 'limit');
  assert.equal(usage.daily.length, 1);
  assert.equal(usage.daily[0].totalTokens, 150);
});

test('aprobaciones: propuesta pendiente, aprobada ejecuta, rechazada no', async () => {
  const store = makeStore();
  const r = await store.chat({ message: 'proponé abrir KNJ' });
  assert.equal(r.ok, true);
  assert.equal(r.proposals.length, 1);
  assert.equal(r.proposals[0].status, 'pending');
  let executed = 0;
  const executors = { open_url: async (a) => { executed += 1;
    return { ok: true, label: 'Abierta', openUrl: a.url }; } };
  const approved = await store.decideApproval(r.proposals[0].id, 'approve', executors);
  assert.equal(approved.ok, true);
  assert.equal(approved.approval.status, 'approved');
  assert.equal(approved.approval.openUrl, 'https://tuweb.knjpro.site');
  assert.equal(executed, 1);
  // Segunda propuesta: rechazo no ejecuta
  const r2 = await store.chat({ message: 'proponé otra vez' });
  const rejected = await store.decideApproval(r2.proposals[0].id, 'reject', executors);
  assert.equal(rejected.approval.status, 'rejected');
  assert.equal(executed, 1);
  // Decidir dos veces no re-ejecuta
  const again = await store.decideApproval(r2.proposals[0].id, 'approve', executors);
  assert.equal(again.ok, false);
  assert.equal(executed, 1);
});

test('health mock: semáforo ok con latencia, sin clave en la respuesta', async () => {
  const store = makeStore();
  const health = await store.health();
  assert.equal(health[0].ok, true);
  assert.equal(typeof health[0].latencyMs, 'number');
  assert.ok(!JSON.stringify(health).includes(SECRET));
});

test('API IA: rutas con token, clave ausente de toda respuesta', async () => {
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-')),
    env: { DECK_AI_API_KEY: SECRET, DECK_AI_BASE_URL: mockBase, DECK_AI_MODEL: 'mock-1' },
  });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  try {
    const providers = await (await fetch(`${base}/api/ai/providers`)).json();
    assert.equal(providers.ok, true);
    assert.equal(providers.configured, true);
    assert.ok(!JSON.stringify(providers).includes(SECRET));
    const chat = await (await fetch(`${base}/api/ai/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'hola desde API' }),
    })).json();
    assert.equal(chat.ok, true);
    assert.ok(!JSON.stringify(chat).includes(SECRET));
    const usage = await (await fetch(`${base}/api/ai/usage?provider=principal`)).json();
    assert.equal(usage.usage.totalTokens, 150);
    const info = await (await fetch(`${base}/api/ai/config-info`)).json();
    assert.equal(info.ok, true); // localhost es admin en modo local
    assert.ok(info.envVars.some((v) => v.name === 'DECK_AI_API_KEY'));
    assert.ok(!JSON.stringify(info).includes(SECRET));
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.version, '0.15.1');
  } finally {
    agent.server.close();
  }
});

test('API IA pública sin clave: estado honesto, no se rompe', async () => {
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-')),
    env: {}, publicMode: true, adminToken: 'token-admin-de-prueba-123456',
  });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  try {
    const pair = await (await fetch(`${base}/api/pair`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: agent.auth.pairCode, name: 'Teléfono' }),
    })).json();
    const headers = { Authorization: `Bearer ${pair.token}`, 'Content-Type': 'application/json' };
    const providers = await (await fetch(`${base}/api/ai/providers`, { headers })).json();
    assert.equal(providers.ok, true);
    assert.equal(providers.configured, false);
    const chat = await (await fetch(`${base}/api/ai/chat`, {
      method: 'POST', headers, body: JSON.stringify({ message: 'hola' }),
    })).json();
    assert.equal(chat.ok, false);
    assert.equal(chat.code, 'sin-clave');
    // config-info es solo admin: el teléfono no lo ve
    const info = await fetch(`${base}/api/ai/config-info`, { headers });
    assert.equal(info.status, 401);
  } finally {
    agent.server.close();
  }
});
