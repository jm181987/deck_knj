import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent } from '../src/agent.js';

let server, base, auth;
before(async () => {
  const agent = createAgent({ dataDir: mkdtempSync(join(tmpdir(), 'deck-')) });
  server = agent.server; auth = agent.auth;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const get = (path, token) => fetch(base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  .then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

test('health público y panel servido', async () => {
  const h = await get('/api/health');
  assert.equal(h.body.ok, true);
  const html = await fetch(base + '/').then((r) => r.text());
  assert.match(html, /Deck/);
  const manifest = await fetch(base + '/manifest.webmanifest').then((r) => r.json());
  assert.equal(manifest.display, 'fullscreen');
});

test('sin token no hay stats desde fuera de localhost… (localhost es admin)', async () => {
  // En este test el cliente es loopback: el agente lo trata como admin.
  const s = await get('/api/stats');
  assert.equal(s.body.ok, true);
  assert.ok(s.body.stats.ram.total > 0);
});

test('flujo completo: pairing → config → acción fuera de allowlist rechazada', async () => {
  const pair = await fetch(base + '/api/pair', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: auth.pairCode, name: 'Test' }),
  }).then((r) => r.json());
  assert.equal(pair.ok, true);
  const cfg = await get('/api/config', pair.token);
  assert.equal(cfg.body.ok, true);
  assert.ok(cfg.body.pages.length >= 1);
  const bad = await fetch(base + '/api/actions/no-existe', {
    method: 'POST', headers: { Authorization: `Bearer ${pair.token}` },
  });
  assert.equal(bad.status, 403);
});

test('webhook con secreto configurado y sin él', async () => {
  const noAuth = await fetch(base + '/api/webhook/ventas', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: 42 }),
  });
  // loopback = admin, así que en el test pasa; el valor queda guardado.
  assert.equal(noAuth.status, 200);
  const s = await get('/api/stats');
  assert.equal(s.body.webhooks.ventas.value, 42);
});

test('editor no puede guardar páginas inválidas', async () => {
  const r = await fetch(base + '/api/config', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pages: [{ name: 'X', widgets: [{ id: 'a', type: 'inventado' }] }] }),
  });
  assert.equal(r.status, 400);
});

test('CSS: [hidden] gana sobre display:flex de pairing/panel', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../public/css/app.css', import.meta.url), 'utf8');
  assert.match(css, /\[hidden\]\{display:none!important\}/);
});
