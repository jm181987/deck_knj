// v0.26.0: los atajos web abren en la PC, no en el teléfono.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateWebUrl, openUrlCommand, openUrlOnPc,
  OpenUrlRateLimit, MAX_URL_LENGTH } from '../src/open-url.js';
import { runAction } from '../src/actions.js';
import { createAgent, VERSION } from '../src/agent.js';
import { WIDGETS } from '../src/widgets.js';

const read = (p) => readFileSync(p, 'utf8');
const fakeSpawn = (calls) => (cmd, args, opts) => {
  calls.push({ cmd, args, opts });
  return { on() {}, unref() {} };
};

test('v0.26.0 validación: solo http/https, sin credenciales ni controles', () => {
  assert.equal(validateWebUrl('https://tuweb.knjpro.site').ok, true);
  assert.equal(validateWebUrl('http://localhost:8766/editor').ok, true);
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'ftp://x.com',
    'https://user:pass@x.com/', 'https://user@x.com/', 'no-es-url', '',
    'https://x.com/con espacio', 'https://x.com/\n', null, 42]) {
    assert.equal(validateWebUrl(bad).ok, false, String(bad));
  }
  assert.equal(validateWebUrl('https://x.com/' + 'a'.repeat(MAX_URL_LENGTH)).ok, false);
});

test('v0.26.0 comandos fijos por SO, URL como un solo argumento sin shell', () => {
  const url = 'https://example.com/a?b=1&c=2';
  assert.deepEqual(openUrlCommand(url, 'win32'),
    ['rundll32', ['url.dll,FileProtocolHandler', url]]);
  assert.deepEqual(openUrlCommand(url, 'darwin'), ['open', [url]]);
  assert.deepEqual(openUrlCommand(url, 'linux'), ['xdg-open', [url]]);
  const calls = [];
  const r = openUrlOnPc(url, { platform: 'win32', spawnImpl: fakeSpawn(calls) });
  assert.equal(r.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.shell, undefined);
  const boom = openUrlOnPc(url, { platform: 'linux',
    spawnImpl: () => { throw new Error('no xdg-open'); } });
  assert.equal(boom.ok, false);
  assert.match(boom.error, /No se pudo abrir en la PC/);
});

test('v0.26.0 rate limit por identidad', () => {
  const limit = new OpenUrlRateLimit({ max: 3, windowMs: 1000 });
  assert.equal(limit.allow('tel', 0), true);
  assert.equal(limit.allow('tel', 10), true);
  assert.equal(limit.allow('tel', 20), true);
  assert.equal(limit.allow('tel', 30), false);
  assert.equal(limit.allow('otro', 30), true);
  assert.equal(limit.allow('tel', 2000), true);
});

test('v0.26.0 acción URL: local abre en PC; público no abre ni devuelve URL', () => {
  const calls = [];
  const action = { id: 'web', label: 'Web', type: 'url', url: 'https://example.com' };
  const local = runAction(action, { local: true, platform: 'linux', spawnImpl: fakeSpawn(calls) });
  assert.equal(local.ok, true);
  assert.equal(local.openedOnPc, true);
  assert.equal(calls.length, 1);
  const pub = runAction(action, { local: false, platform: 'linux', spawnImpl: fakeSpawn(calls) });
  assert.equal(pub.ok, false);
  assert.equal(pub.code, 'solo-agente-local');
  assert.match(pub.error, /Solo con agente local/);
  assert.equal(pub.openUrl, undefined);
  assert.equal(calls.length, 1, 'en público no se spawnea nada');
});

async function withAgent(opts, fn) {
  const agent = createAgent({ dataDir: mkdtempSync(join(tmpdir(), 'deck-')), ...opts });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  try { return await fn(base, agent); } finally { agent.server.close(); }
}
const post = (base, path, body, token) => fetch(base + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

test('v0.26.0 smoke: agente local abre el atajo en la PC (spawn simulado)', async () => {
  const calls = [];
  await withAgent({ openUrlSpawn: fakeSpawn(calls), controlPlatform: 'win32' }, async (base) => {
    const r = await post(base, '/api/open-url',
      { url: 'https://tuweb.knjpro.site', source: 'atajo-web' });
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.equal(r.body.host, 'tuweb.knjpro.site');
    assert.deepEqual(calls.map((c) => [c.cmd, c.args]),
      [['rundll32', ['url.dll,FileProtocolHandler', 'https://tuweb.knjpro.site/']]]);
    const bad = await post(base, '/api/open-url', { url: 'file:///etc/passwd' });
    assert.equal(bad.status, 400);
    assert.equal(calls.length, 1);
  });
});

test('v0.26.0 público/demo: 403 «Solo con agente local», nada se abre', async () => {
  for (const opts of [{ publicMode: true, adminToken: 'tok-admin' }, { demoMode: true }]) {
    const calls = [];
    await withAgent({ ...opts, openUrlSpawn: fakeSpawn(calls) }, async (base) => {
      const r = await post(base, '/api/open-url',
        { url: 'https://example.com' }, opts.adminToken);
      assert.equal(r.status, 403, JSON.stringify(opts));
      assert.match(r.body.error, /Solo con agente local/);
      assert.equal(r.body.openUrl, undefined);
      assert.equal(calls.length, 0);
    });
  }
});

test('v0.26.0 sin pairing en público: 401, nada se abre', async () => {
  const calls = [];
  await withAgent({ publicMode: true, adminToken: 'tok-admin',
    openUrlSpawn: fakeSpawn(calls) }, async (base) => {
    const r = await post(base, '/api/open-url', { url: 'https://example.com' });
    assert.equal(r.status, 401);
    assert.equal(calls.length, 0);
  });
});

test('v0.26.0 panel: atajos sin window.open; excepciones documentadas', () => {
  const widgets = read('public/js/widgets.js');
  assert.equal(VERSION, '0.26.0');
  assert.match(widgets, /openShortcutOnPc\(ctx, ctx\.props\.url, 'atajo-web'\)/);
  assert.match(widgets, /Abriendo en la PC…/);
  assert.doesNotMatch(widgets, /window\.open\(ctx\.props\.url/);
  assert.doesNotMatch(widgets, /approval\?\.openUrl/);
  assert.doesNotMatch(widgets, /window\.open\(b\.dataset\.url/);
  // Únicos window.open/href externos: mapa GPS del teléfono y release.
  const opens = widgets.match(/window\.open/g) || [];
  assert.equal(opens.length, 1);
  assert.match(widgets, /Excepción documentada \(v0\.26\.0\): el mapa/);
  assert.match(widgets, /Excepción documentada \(v0\.26\.0\): enlace informativo/);
  const shortcut = WIDGETS.find((w) => w.id === 'shortcut');
  assert.match(shortcut.description, /Abre una URL en la PC/);
  const i18n = read('public/js/i18n-widgets.js');
  assert.match(i18n, /Abre uma URL no PC/);
  assert.match(i18n, /Opens a URL on the PC/);
  assert.match(i18n, /Abrindo no PC…/);
  assert.match(i18n, /Opening on the PC…/);
});
