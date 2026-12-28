// v0.24.0: lectura total de la PC — rutas del agente, niveles por
// dispositivo, auditoría y bloqueo en público. Solo lectura.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent } from '../src/agent.js';

let server, base, auth, pair, filesDir, txtPath, imgPath;
const req = async (path, { token, method = 'GET', body } = {}) => {
  const r = await fetch(base + path, { method,
    headers: { 'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await r.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { /* binario */ }
  return { status: r.status, body: parsed, text, headers: r.headers };
};

before(async () => {
  filesDir = mkdtempSync(join(tmpdir(), 'deck-pc-files-'));
  mkdirSync(join(filesDir, 'sub'));
  txtPath = join(filesDir, 'nota.txt');
  writeFileSync(txtPath, 'hola PC\nsegunda línea\n');
  writeFileSync(join(filesDir, 'sub', 'buscame.log'), 'log');
  imgPath = join(filesDir, 'foto.png');
  writeFileSync(imgPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-pc-data-')),
    env: { DECK_TEST_SECRET: 'valor-secreto', PATH: process.env.PATH },
  });
  server = agent.server; auth = agent.auth;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  pair = await req('/api/pair', { method: 'POST',
    body: { code: auth.pairCode, name: 'Teléfono PC' } }).then((r) => r.body);
  assert.equal(pair.ok, true);
});
after(() => server.close());

test('v0.24.0 pc: sin permiso el teléfono no lee; el dueño activa lectura', async () => {
  const status = await req('/api/pc/status', { token: pair.token });
  assert.equal(status.body.level, 'none');
  assert.equal(status.body.canRead, false);
  const denied = await req(`/api/pc/browse?path=${encodeURIComponent(filesDir)}`,
    { token: pair.token });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, 'sin-permiso-dispositivo');
  // El dueño (loopback admin) activa solo lectura.
  const set = await req(`/api/pc/permissions/${pair.deviceId}`,
    { method: 'PUT', body: { level: 'read' } });
  assert.equal(set.body.ok, true);
  const browse = await req(`/api/pc/browse?path=${encodeURIComponent(filesDir)}`,
    { token: pair.token });
  assert.equal(browse.body.ok, true);
  assert.ok(browse.body.entries.some((e) => e.name === 'nota.txt'));
  assert.ok(browse.body.entries.some((e) => e.name === 'sub' && e.type === 'dir'));
});

test('v0.24.0 pc: preview texto/imagen, descarga según nivel y auditoría', async () => {
  const preview = await req(`/api/pc/preview?path=${encodeURIComponent(txtPath)}`,
    { token: pair.token });
  assert.equal(preview.body.kind, 'text');
  assert.match(preview.body.text, /hola PC/);
  const img = await req(`/api/pc/preview?path=${encodeURIComponent(imgPath)}`,
    { token: pair.token });
  assert.equal(img.body.kind, 'image');
  // Solo lectura: descargar no.
  const dlDenied = await req(
    `/api/pc/file?download=1&path=${encodeURIComponent(txtPath)}`,
    { token: pair.token });
  assert.equal(dlDenied.status, 403);
  // Inline (preview) sí.
  const inline = await fetch(`${base}/api/pc/file?path=${encodeURIComponent(imgPath)}`,
    { headers: { Authorization: `Bearer ${pair.token}` } });
  assert.equal(inline.status, 200);
  assert.match(inline.headers.get('content-type'), /image\/png/);
  await inline.arrayBuffer();
  // Subir a lectura+descarga: descarga con nombre real.
  await req(`/api/pc/permissions/${pair.deviceId}`,
    { method: 'PUT', body: { level: 'download' } });
  const dl = await fetch(`${base}/api/pc/file?download=1&path=${encodeURIComponent(txtPath)}`,
    { headers: { Authorization: `Bearer ${pair.token}` } });
  assert.equal(dl.status, 200);
  assert.match(dl.headers.get('content-disposition'), /nota\.txt/);
  assert.match(await dl.text(), /hola PC/);
  // Auditoría visible para el dueño, con quién/qué.
  const perms = await req('/api/pc/permissions');
  assert.equal(perms.body.ok, true);
  assert.equal(perms.body.devices[0].level, 'download');
  assert.ok(perms.body.audit.some((a) => a.action === 'descargar'
    && a.target === txtPath && a.ok));
  assert.ok(perms.body.audit.some((a) => a.action === 'lectura-denegada'));
  // El teléfono no ve permisos ni auditoría.
  const noPerms = await req('/api/pc/permissions', { token: pair.token });
  assert.equal(noPerms.status, 403);
});

test('v0.24.0 pc: búsqueda acotada, rutas relativas rechazadas y sistema', async () => {
  const start = await req('/api/pc/search', { token: pair.token, method: 'POST',
    body: { root: filesDir, query: 'buscame' } });
  assert.equal(start.body.ok, true);
  let job = start.body.job;
  for (let i = 0; i < 50 && job.status === 'running'; i += 1) {
    await new Promise((r) => setTimeout(r, 50));
    job = (await req(`/api/pc/search/${job.id}`, { token: pair.token })).body.job;
  }
  assert.equal(job.status, 'done');
  assert.ok(job.results.some((r) => r.name === 'buscame.log'));
  const rel = await req('/api/pc/browse?path=../../etc', { token: pair.token });
  assert.equal(rel.status, 400);
  const env = await req('/api/pc/system/env', { token: pair.token });
  assert.equal(env.body.ok, true);
  const secret = (env.body.items || []).find((i) => i.name === 'DECK_TEST_SECRET');
  assert.ok(secret, 'la variable aparece');
  assert.ok(!String(secret.value).includes('valor-secreto'),
    'valor sensible enmascarado por defecto');
  const processes = await req('/api/pc/system/processes', { token: pair.token });
  assert.equal(processes.body.ok, true);
  assert.ok((processes.body.items?.length || 0) > 0 || processes.body.text);
});

test('v0.24.0 pc: revocar el nivel corta al instante', async () => {
  await req(`/api/pc/permissions/${pair.deviceId}`,
    { method: 'PUT', body: { level: 'none' } });
  const denied = await req(`/api/pc/browse?path=${encodeURIComponent(filesDir)}`,
    { token: pair.token });
  assert.equal(denied.status, 403);
});

test('v0.24.0 pc: en modo público nunca se lee el servidor', async () => {
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-pc-pub-')),
    publicMode: true, adminToken: 'token-admin-de-prueba',
  });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const pubBase = `http://127.0.0.1:${agent.server.address().port}`;
  try {
    const browse = await fetch(
      `${pubBase}/api/pc/browse?path=${encodeURIComponent(filesDir)}`,
      { headers: { Authorization: 'Bearer token-admin-de-prueba' } });
    assert.equal(browse.status, 403);
    const body = await browse.json();
    assert.equal(body.code, 'publico');
    const status = await fetch(`${pubBase}/api/pc/status`,
      { headers: { Authorization: 'Bearer token-admin-de-prueba' } })
      .then((r) => r.json());
    assert.equal(status.canRead, false);
    assert.equal(status.blocked, 'publico');
  } finally {
    agent.server.close();
  }
});
