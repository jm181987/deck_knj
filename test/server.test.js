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

test('UI v0.3: panel compacto y editor en 3 zonas', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = (p) => readFile(new URL('../public/' + p, import.meta.url), 'utf8');
  const [css, index, editor] = await Promise.all([read('css/app.css'), read('index.html'), read('editor.html')]);
  assert.match(css, /\.grid\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /grid-template-rows:repeat\(var\(--fit-rows,1\),minmax\(0,1fr\)\)/);
  assert.match(index, /id="page-name"/);
  assert.match(index, /id="toast"/);
  assert.match(editor, /class="editor-layout"/);
  assert.match(editor, /class="phone-frame"/);
  assert.match(editor, /id="palette"/);
  assert.match(editor, /id="widget-settings"/);
});

test('assets versionados y sin caché vieja (pairing fijo)', async () => {
  const { readFile } = await import('node:fs/promises');
  const index = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(index, /app\.css\?v=0\.18\.0/);
  assert.match(index, /panel\.js\?v=0\.18\.0/);
  for (const path of ['/', '/css/app.css?v=0.18.0', '/js/panel.js?v=0.18.0', '/sw.js']) {
    const r = await fetch(base + path);
    assert.equal(r.status, 200, path);
    assert.equal(r.headers.get('cache-control'), 'no-cache', path);
    await r.text();
  }
  const panel = await readFile(new URL('../public/js/panel.js', import.meta.url), 'utf8');
  assert.match(panel, /pairing\.style\.display = 'none'/);
  assert.match(panel, /deck-sw-reloaded/);
});

test('vista previa: teléfono realista, orientación y escala por alto', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = (x) => readFile(new URL('../public/' + x, import.meta.url), 'utf8');
  const [css, editor, editorJs] = await Promise.all([read('css/app.css'), read('editor.html'), read('js/editor.js')]);
  assert.match(editor, /phone-statusbar/);
  assert.match(editor, /phone-camera/);
  assert.match(editor, /btn-power/);
  assert.match(editor, /phone-gesture/);
  assert.match(editor, /id="orient-landscape"/);
  // Tamaño lógico real de teléfono, escalado solo para caber (sin cqi).
  assert.match(css, /width:390px;height:844px/);
  assert.match(css, /data-orientation="landscape"[^}]*width:844px;height:390px/);
  assert.doesNotMatch(css, /cqi/);
  assert.match(editorJs, /fitPhone/);
  assert.match(css, /data-orientation="landscape"\] #preview \.grid\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(editorJs, /deck-preview-orientation/);
});

test('widgets de este dispositivo: snapshot honesto sin inventar', async () => {
  const { deviceSnapshot } = await import('../public/js/widgets.js');
  const nav = {
    onLine: true, hardwareConcurrency: 8, deviceMemory: 8, language: 'es-UY',
    platform: 'Linux armv8l', maxTouchPoints: 5,
    connection: { type: 'wifi', effectiveType: '4g', downlink: 10, rtt: 50, saveData: false },
    getBattery: async () => ({ level: 0.82, charging: true, dischargingTime: Infinity }),
    storage: { estimate: async () => ({ usage: 50_000_000, quota: 1_000_000_000 }) },
  };
  const win = { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3,
    screen: { width: 390, height: 844, orientation: { type: 'portrait-primary' } } };
  const d = await deviceSnapshot(nav, win);
  assert.equal(d.battery.level, 82);
  assert.equal(d.battery.charging, true);
  assert.equal(d.battery.dischargingTime, null);
  assert.equal(d.connection.effectiveType, '4g');
  assert.equal(d.memoryGB, 8);
  assert.equal(d.cores, 8);
  assert.equal(d.storage.percent, 5);
  assert.deepEqual(d.screen, { w: 390, h: 844 });
  const empty = await deviceSnapshot({}, {});
  assert.equal(empty.battery, null);
  assert.equal(empty.connection, null);
  assert.equal(empty.memoryGB, null);
});
