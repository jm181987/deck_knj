// v0.20.0: funciona perfecto e individualmente para cada persona.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { createAgent, VERSION } from '../src/agent.js';
import { ConfigStore } from '../src/config.js';
import { AgentLog, BackupStore, listenWithFallback, redactSecrets,
  recoverCorruptDataFiles } from '../src/robustness.js';
import { scopedStorageKey, clearOtherOwnersStorage } from '../public/js/widgets.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'deck-v019-'));
async function start(opts = {}) {
  const agent = createAgent({ dataDir: tmp(), env: {}, ...opts });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  const call = async (path, { token = null, method = 'GET', body = null } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  const pair = async (name) => {
    const code = (await call('/api/pairing')).body.code;
    const r = await call('/api/pair', { method: 'POST', body: { code, name } });
    assert.equal(r.body.ok, true);
    return r.body;
  };
  return { ...agent, base, call, pair,
    close: () => new Promise((r) => agent.server.close(r)) };
}

test('v0.20.0: dos teléfonos no se pisan layout, perfil ni sesiones IA', async () => {
  const a = await start();
  try {
    assert.equal(VERSION, '0.26.0');
    const ana = await a.pair('Ana');
    const beto = await a.pair('Beto');
    assert.notEqual(ana.deviceId, beto.deviceId);
    const cfgAna = (await a.call('/api/config', { token: ana.token })).body;
    const cfgBeto = (await a.call('/api/config', { token: beto.token })).body;
    assert.equal(cfgAna.hasOwnLayout, true);
    assert.equal(cfgBeto.hasOwnLayout, true);
    assert.equal(cfgAna.layout, `device:${ana.deviceId}`);
    // Copia inicial independiente: ids de widget distintos.
    const idsAna = cfgAna.pages.flatMap((p) => p.widgets.map((w) => w.id));
    const idsBeto = cfgBeto.pages.flatMap((p) => p.widgets.map((w) => w.id));
    assert.ok(idsAna.every((id) => !idsBeto.includes(id)));
    // Ana cambia su layout; Beto no se entera.
    const pages = JSON.parse(JSON.stringify(cfgAna.pages));
    pages[0].name = 'Solo Ana';
    const put = await a.call('/api/config', { token: ana.token, method: 'PUT',
      body: { layout: cfgAna.layout, pages } });
    assert.equal(put.status, 401, 'un dispositivo no edita por API; edita el admin');
    const putAdmin = await a.call('/api/config', { method: 'PUT',
      body: { layout: cfgAna.layout, pages } });
    assert.equal(putAdmin.body.ok, true);
    const betoAfter = (await a.call('/api/config', { token: beto.token })).body;
    assert.notEqual(betoAfter.pages[0].name, 'Solo Ana');
    // Beto no puede leer el layout de Ana.
    const cross = await a.call(`/api/config?layout=device:${ana.deviceId}`,
      { token: beto.token });
    assert.equal(cross.status, 403);
    // Perfil: cada uno el suyo, editable por el propio dispositivo.
    const prof = await a.call(`/api/devices/${ana.deviceId}`,
      { token: ana.token, method: 'PATCH',
        body: { name: 'Ana ⭐', avatar: '⭐', color: 'rose' } });
    assert.equal(prof.body.profile.name, 'Ana ⭐');
    assert.equal(prof.body.profile.color, 'rose');
    const profCross = await a.call(`/api/devices/${ana.deviceId}`,
      { token: beto.token, method: 'PATCH', body: { name: 'Hackeada' } });
    assert.equal(profCross.status, 401);
    // Sesiones IA aisladas por dueño.
    a.ai.state.sessions.push(
      { id: 'sesana', ownerId: ana.deviceId, name: 'De Ana', providerId: 'p',
        model: 'm', messages: [{ role: 'user', content: 'secreto ana' }],
        createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      { id: 'sesbeto', ownerId: beto.deviceId, name: 'De Beto', providerId: 'p',
        model: 'm', messages: [], createdAt: '2026-01-01', updatedAt: '2026-01-01' });
    a.ai.save();
    const sesBeto = (await a.call('/api/ai/sessions', { token: beto.token })).body;
    assert.deepEqual(sesBeto.sessions.map((s) => s.id), ['sesbeto']);
    const sesCross = await a.call('/api/ai/sessions/sesana', { token: beto.token });
    assert.equal(sesCross.status, 404);
    // Notificaciones: leído por dispositivo.
    const n = a.automation.addNotification({ title: 'Aviso', message: 'hola' });
    await a.call('/api/automation/notifications/read',
      { token: ana.token, method: 'POST', body: { id: n.id } });
    const unreadBeto = (await a.call('/api/automation/notifications',
      { token: beto.token })).body;
    assert.equal(unreadBeto.unread, 1);
    // Borrar a Ana no toca a Beto.
    const del = await a.call(`/api/devices/${ana.deviceId}`, { method: 'DELETE' });
    assert.equal(del.body.ok, true);
    assert.equal(a.store.hasOwnLayout(ana.deviceId), false);
    assert.equal(a.store.hasOwnLayout(beto.deviceId), true);
    assert.equal(a.ai.getSession('sesana', 'admin'), null);
    assert.ok(a.ai.getSession('sesbeto', 'admin'));
    const betoStill = await a.call('/api/config', { token: beto.token });
    assert.equal(betoStill.body.ok, true);
    // Su token ya no es identidad de dispositivo (desde loopback el
    // harness cae en admin local, como el editor en la propia PC).
    assert.equal(a.auth.identityFor(ana.token), null);
    const anaGone = await a.call('/api/config', { token: ana.token });
    assert.notEqual(anaGone.body.layout, `device:${ana.deviceId}`);
  } finally { await a.close(); }
});

test('v0.20.0: export/import roundtrip sin secretos y solo lo propio', async () => {
  const a = await start();
  try {
    const ana = await a.pair('Ana');
    const beto = await a.pair('Beto');
    const exp = (await a.call('/api/export', { token: ana.token })).body.export;
    assert.equal(exp.format, 'deck-knj-config');
    assert.equal(exp.profile.name, 'Ana');
    const text = JSON.stringify(exp);
    assert.ok(!/tokenHash|adminHash|apiKey|password|webhookSecrets/.test(text));
    // Beto no exporta lo de Ana.
    const cross = await a.call(`/api/export?layout=device:${ana.deviceId}`,
      { token: beto.token });
    assert.equal(cross.status, 403);
    // Importar en Beto: páginas iguales, ids nuevos, perfil de Ana no pisa
    // el nombre si se importa como admin a su layout (perfil viaja).
    const imp = await a.call('/api/import', { method: 'POST',
      body: { layout: `device:${beto.deviceId}`, data: exp } });
    assert.equal(imp.body.ok, true);
    const cfgBeto = (await a.call('/api/config', { token: beto.token })).body;
    assert.deepEqual(cfgBeto.pages.map((p) => p.name), exp.pages.map((p) => p.name));
    const expIds = exp.pages.flatMap((p) => p.widgets.map((w) => w.id));
    const betoIds = cfgBeto.pages.flatMap((p) => p.widgets.map((w) => w.id));
    assert.ok(betoIds.every((id) => !expIds.includes(id)), 'ids frescos al importar');
    // Archivo inválido rechazado sin tocar nada.
    const bad = await a.call('/api/import', { token: ana.token, method: 'POST',
      body: { data: { format: 'otro', pages: [] } } });
    assert.equal(bad.status, 400);
  } finally { await a.close(); }
});

test('v0.20.0: backup automático, restore en caliente y JSON corrupto', async () => {
  const dir = tmp();
  const store = new ConfigStore(dir);
  const backups = new BackupStore(dir);
  const first = backups.create('prueba');
  assert.ok(first.files.includes('config.json'));
  // Cambiar config y restaurar: vuelve el contenido del backup.
  const pages = JSON.parse(JSON.stringify(store.config.pages));
  pages[0].name = 'Cambiada';
  store.updatePages(pages);
  assert.equal(JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')).pages[0].name,
    'Cambiada');
  const restored = backups.restore(first.id);
  assert.equal(restored.ok, true);
  store.reload();
  assert.notEqual(store.config.pages[0].name, 'Cambiada');
  // Corrupto: se aparta y se restaura del backup.
  writeFileSync(join(dir, 'config.json'), '{roto');
  const recovered = recoverCorruptDataFiles(dir);
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0].restoredFrom, first.id);
  assert.ok(existsSync(join(dir, recovered[0].aside)));
  assert.doesNotThrow(() => JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')));
  // Restore por API con recarga.
  const a = await start();
  try {
    const list = (await a.call('/api/backup')).body.backups;
    assert.ok(list.length >= 1, 'backup automático al arrancar');
    const created = await a.call('/api/backup', { method: 'POST', body: {} });
    assert.equal(created.body.ok, true);
    const res = await a.call('/api/backup/restore', { method: 'POST',
      body: { id: created.body.backup.id } });
    assert.equal(res.body.ok, true);
    assert.equal(res.body.restartRequired, false);
    const badId = await a.call('/api/backup/restore', { method: 'POST',
      body: { id: '../etc' } });
    assert.equal(badId.status, 400);
  } finally { await a.close(); }
});

test('v0.20.0: onboarding y diagnóstico con semáforos (mock audio/OBS)', async () => {
  const a = await start({
    diagnosticsAudio: async () => ({ ok: true, volume: 40, apps: [{}, {}] }),
    diagnosticsObs: async () => ({ connected: true, currentScene: 'Principal' }),
  });
  try {
    let onb = (await a.call('/api/onboarding')).body;
    assert.equal(onb.steps.find((s) => s.id === 'agent').done, true);
    assert.equal(onb.steps.find((s) => s.id === 'pair').done, false);
    await a.pair('Ana');
    await a.call('/api/onboarding', { method: 'POST',
      body: { templateId: 'inicio', completed: true } });
    onb = (await a.call('/api/onboarding')).body;
    assert.ok(onb.steps.every((s) => s.done));
    // OBS configurado para que el diagnóstico deep use el mock.
    a.obs.setConfig({ url: 'ws://127.0.0.1:4455', hostname: '127.0.0.1',
      port: 4455, tls: false, password: 'x', source: 'panel' });
    const diag = (await a.call('/api/diagnostics?deep=1')).body;
    const byId = Object.fromEntries(diag.checks.map((c) => [c.id, c]));
    assert.equal(byId.agent.status, 'ok');
    assert.equal(byId.pairing.status, 'ok');
    assert.equal(byId.obs.status, 'ok');
    assert.match(byId.obs.detail, /Principal/);
    assert.equal(byId.audio.status, 'ok');
    assert.ok(['ok', 'warn'].includes(diag.summary.overall));
    assert.ok(Array.isArray(diag.backups) && Array.isArray(diag.logs));
    // Sin admin (dispositivo) no hay diagnóstico.
    const dev = await a.pair('Beto');
    const denied = await a.call('/api/diagnostics', { token: dev.token });
    assert.equal(denied.status, 401);
  } finally { await a.close(); }
});

test('v0.20.0: logs rotados sin secretos y puerto ocupado con alternativa', async () => {
  const dir = tmp();
  const log = new AgentLog(dir, { maxBytes: 600, memory: 50 });
  log.error('falló con Bearer abcdefghijklmnop y password=hunter2');
  for (let i = 0; i < 30; i += 1) log.info(`línea ${i} ${'x'.repeat(40)}`);
  const text = readFileSync(join(dir, 'logs', 'agent.log'), 'utf8')
    + (existsSync(join(dir, 'logs', 'agent.log.1'))
      ? readFileSync(join(dir, 'logs', 'agent.log.1'), 'utf8') : '');
  assert.ok(!text.includes('hunter2'));
  assert.ok(!text.includes('abcdefghijklmnop'));
  assert.match(redactSecrets('api_key=sk-123456789012345'), /redactado/);
  assert.ok(log.list(5).length === 5);
  // Puerto ocupado: escucha en el siguiente y avisa.
  const blocker = createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const busyPort = blocker.address().port;
  const server = createServer((req, res) => res.end('ok'));
  try {
    const result = await listenWithFallback(server,
      { port: busyPort, host: '127.0.0.1', attempts: 5 });
    assert.equal(result.changed, true);
    assert.ok(result.port > busyPort);
    await new Promise((r) => server.close(r));
    // En público no cambia el puerto: error claro.
    const server2 = createServer();
    await assert.rejects(
      listenWithFallback(server2, { port: busyPort, host: '127.0.0.1', publicMode: true }),
      /está ocupado/);
  } finally {
    await new Promise((r) => blocker.close(r));
  }
});

test('v0.20.0: claves locales del panel aisladas por dispositivo', () => {
  assert.equal(scopedStorageKey({ deviceId: 'ana1' }, 'notes-w1'), 'deck:ana1:notes-w1');
  assert.notEqual(scopedStorageKey({ deviceId: 'ana1' }, 'notes-w1'),
    scopedStorageKey({ deviceId: 'beto2' }, 'notes-w1'));
  const data = new Map([
    ['deck:ana1:notes-w1', 'de ana'], ['deck:beto2:notes-w1', 'de beto'],
    ['deck-notes-vieja', 'legado'], ['deck-lang', 'es'], ['deck-token', 'x'],
  ]);
  const storage = {
    get length() { return data.size; },
    key: (i) => [...data.keys()][i],
    removeItem: (k) => data.delete(k),
  };
  const removed = clearOtherOwnersStorage(storage, 'beto2');
  assert.equal(removed, 2);
  assert.ok(data.has('deck:beto2:notes-w1'));
  assert.ok(data.has('deck-lang'));
});
