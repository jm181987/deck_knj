// v0.27.2 regresión: Jorge tocó +Control con editor v0.27.1 y el
// agente respondió «Nivel inválido: control. Válidos: none, read,
// download.» Causa: instalador reemplazó archivos en disco pero el
// proceso viejo siguió en memoria (estáticos se leen de disco, API no).
// Ahora: health/permissions exponen niveles, el editor detecta agente
// sin control y avisa en vez de fallar, el error sugiere actualizar,
// el agente vigila la versión en disco y el instalador cierra el
// proceso anterior y relanza la bandeja en silencio.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent, VERSION } from '../src/agent.js';
import { PcAccessStore } from '../src/pc-access.js';
import { diskVersion, startDiskVersionWatch } from '../src/update.js';
import { agentControlSupport } from '../public/js/pc-access.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('v0.27.2 editor: agente viejo sin control se detecta, no explota', () => {
  // Health pre-v0.27.2: solo version, sin pcLevels. Permissions viejo:
  // sin supportedLevels ni version. Es exactamente el caso en vivo.
  const old = agentControlSupport(
    { ok: true, name: 'Deck KNJ', version: '0.26.0', demo: false },
    { ok: true, devices: [], audit: [] });
  assert.equal(old.supported, false);
  assert.equal(old.outdated, true);
  assert.equal(old.agentVersion, '0.26.0');
  // Agente que declara niveles sin control: también outdated.
  const declared = agentControlSupport(
    { version: '0.26.0', pcLevels: ['none', 'read', 'download'] }, null);
  assert.equal(declared.outdated, true);
  assert.deepEqual(declared.levels, ['none', 'read', 'download']);
  // Agente nuevo: soporta control, sin aviso.
  const fresh = agentControlSupport(
    { version: VERSION, pcLevels: ['none', 'read', 'download', 'control'] },
    { supportedLevels: ['none', 'read', 'download', 'control'], agentVersion: VERSION });
  assert.equal(fresh.supported, true);
  assert.equal(fresh.outdated, false);
  // Sin ninguna evidencia no se bloquea: manda el error mapeado.
  const unknown = agentControlSupport(null, null);
  assert.equal(unknown.outdated, false);
});

test('v0.27.2 editor: aviso con botón de actualización y +Control deshabilitado', () => {
  const js = read('public/js/pc-access.js');
  assert.match(js, /Tu agente es v\{version\} y no soporta control: actualizalo\./);
  assert.match(js, /data-act="update-agent"/);
  assert.match(js, /\/api\/update\/apply/);
  assert.match(js, /releases\/latest/);
  assert.match(js, /blockedLevel = agentOutdated && level === 'control'/);
  // El error crudo de un agente viejo nunca se muestra tal cual.
  assert.match(js, /Nivel inválido\/i\.test/);
});

test('v0.27.2 backend: nivel desconocido sugiere actualizar el agente', () => {
  const store = new PcAccessStore(mkdtempSync(join(tmpdir(), 'deck-pc-lvl-')));
  const r = store.setLevel('dev1', 'turbo');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'nivel-invalido');
  assert.match(r.error, /Nivel inválido: turbo/);
  assert.match(r.error, /actualizalo, o reinicialo/);
  assert.match(r.hint, /Actualizar ahora/);
  assert.equal(store.setLevel('dev1', 'control').ok, true);
});

test('v0.27.2 agente: vigila la versión en disco y avisa el desfasaje', () => {
  assert.equal(diskVersion('/no/existe'), null);
  let tick = null;
  let mismatch = null;
  const stop = startDiskVersionWatch({
    rootDir: '/deck', current: '0.27.2', intervalMs: 1000,
    readImpl: () => JSON.stringify({ version: '0.28.0' }),
    setIntervalImpl: (fn) => { tick = fn; return { unref() {} }; },
    clearIntervalImpl: () => {},
    onMismatch: (info) => { mismatch = info; },
  });
  tick();
  assert.deepEqual(mismatch, { current: '0.27.2', onDisk: '0.28.0' });
  tick(); // una sola vez
  assert.deepEqual(mismatch, { current: '0.27.2', onDisk: '0.28.0' });
  stop();
  // Misma versión en disco: no pasa nada.
  let tick2 = null; let fired = false;
  startDiskVersionWatch({
    rootDir: '/deck', current: '0.27.2',
    readImpl: () => JSON.stringify({ version: '0.27.2' }),
    setIntervalImpl: (fn) => { tick2 = fn; return { unref() {} }; },
    clearIntervalImpl: () => {},
    onMismatch: () => { fired = true; },
  });
  tick2();
  assert.equal(fired, false);
});

test('v0.27.2 instalador/paquete: src completo, cierra el viejo, relanza en silencio', () => {
  const iss = read('installer/deck-knj.iss');
  // Todo src/ (incluye pc-access.js y pc-control.js nuevos).
  assert.match(iss, /Source: "\.\.\\src\\\*"; DestDir: "\{app\}\\src"; Flags: recursesubdirs/);
  assert.match(iss, /stop-deck\.ps1"; Flags: dontcopy/);
  assert.match(iss, /CurStepChanged/);
  assert.match(iss, /ssInstall/);
  // En actualización silenciosa la bandeja se relanza igual.
  assert.match(iss, /tray-windows\.ps1.*Check: WizardSilent/);
  const pkg = read('scripts/package.sh');
  assert.match(pkg, /cp -r src public/);
  assert.match(pkg, /stop-deck\.ps1/);
  const stop = read('scripts/stop-deck.ps1');
  assert.match(stop, /agent\.js/);
  assert.match(stop, /tray-windows\.ps1/);
  // La actualización Linux/macOS reemplaza src entero y reinicia.
  const update = read('src/update.js');
  assert.match(update, /const entries = \['src', 'public', 'package\.json', 'scripts'/);
  assert.match(update, /await rm\(join\(this\.rootDir, entry\)/);
});

let server, base;
before(async () => {
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-mismatch-data-')),
    env: { PATH: process.env.PATH },
  });
  server = agent.server;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('v0.27.2 health y permissions exponen versión y niveles soportados', async () => {
  const health = await fetch(base + '/api/health').then((r) => r.json());
  assert.equal(health.version, VERSION);
  assert.deepEqual(health.pcLevels, ['none', 'read', 'download', 'control']);
  assert.equal(health.capabilities.pcControl, true);
  const perms = await fetch(base + '/api/pc/permissions').then((r) => r.json());
  assert.equal(perms.agentVersion, VERSION);
  assert.deepEqual(perms.supportedLevels, ['none', 'read', 'download', 'control']);
  // Y el editor, con estas respuestas, no marca agente viejo.
  assert.equal(agentControlSupport(health, perms).outdated, false);
});
