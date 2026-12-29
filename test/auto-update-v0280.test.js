// v0.28.0: auto-actualización de la app de PC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AutoUpdateScheduler, AutoUpdater, UpdateChecker, sha256Hex } from '../src/update.js';
import { normalizeConnectionSection, resolveConnections } from '../src/connections.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'deck-autoupd-'));
const DL = 'https://github.com/jm181987/deck_knj/releases/download/v0.99.0/';
const EXE = Buffer.from('instalador-falso-deck-knj');

function mockFetch({ sums = null } = {}) {
  const assets = [
    { name: 'DeckKNJ-Setup.exe', browser_download_url: `${DL}DeckKNJ-Setup.exe`, size: EXE.length },
    ...(sums === null ? [] : [{
      name: 'SHA256SUMS.txt', browser_download_url: `${DL}SHA256SUMS.txt`,
      size: Buffer.byteLength(sums),
    }]),
  ];
  const downloads = { 'DeckKNJ-Setup.exe': EXE };
  if (sums !== null) downloads['SHA256SUMS.txt'] = Buffer.from(sums);
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    if (String(url).includes('api.github.com')) {
      return { status: 200, ok: true, headers: { get: () => null },
        json: async () => ({ tag_name: 'v0.99.0',
          html_url: 'https://github.com/jm181987/deck_knj/releases/tag/v0.99.0',
          assets }) };
    }
    const buf = downloads[String(url).split('/').pop()];
    if (!buf) return { status: 404, ok: false, arrayBuffer: async () => new ArrayBuffer(0) };
    return { status: 200, ok: true,
      arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) };
  };
  return { fetchImpl, calls };
}

function setup({ auto = true, publicMode = false, demo = false, busy = false,
  sums = `${sha256Hex(EXE)}  DeckKNJ-Setup.exe\n`, now = () => Date.now() } = {}) {
  const dir = tmp();
  const { fetchImpl, calls } = mockFetch({ sums });
  const checker = new UpdateChecker({ current: '0.28.0', fetchImpl });
  checker.running = true; // chequeo periódico en marcha (main)
  const spawns = [];
  const updater = new AutoUpdater({ checker, current: '0.28.0', platform: 'win32',
    publicMode, fetchImpl, downloadDir: join(dir, 'updates'), rootDir: dir,
    spawnImpl: (...a) => { spawns.push(a); return { unref() {} }; },
    statePath: join(dir, 'updates', 'state.json'), now });
  const restarts = [];
  const timers = [];
  const scheduler = new AutoUpdateScheduler({ checker, updater, auto, publicMode,
    isDemo: () => demo, isBusy: () => busy,
    onRestart: (r) => restarts.push(r), now,
    setTimeoutImpl: (fn, ms) => { timers.push({ fn, ms }); return { unref() {} }; },
    clearTimeoutImpl: () => {} });
  return { dir, checker, updater, scheduler, spawns, restarts, timers, calls };
}

test('auto: release nueva dispara instalación silenciosa y reinicio', async () => {
  const { checker, scheduler, spawns, restarts, dir } = setup();
  const info = await checker.check({ force: true });
  assert.equal(info.updateAvailable, true);
  const decision = await scheduler.maybeUpdate(info);
  assert.equal(decision.action, 'install');
  assert.equal(spawns.length, 1);
  assert.match(spawns[0][0], /DeckKNJ-Setup\.exe$/);
  assert.ok(spawns[0][1].includes('/VERYSILENT'));
  assert.equal(restarts.length, 1);
  // Registro persistente: pendiente hasta que el agente nuevo confirme.
  const state = JSON.parse(readFileSync(join(dir, 'updates', 'state.json'), 'utf8'));
  assert.equal(state.pending.to, '0.99.0');
  assert.equal(state.pending.auto, true);
  // Agente nuevo (v0.99.0) confirma la actualización al arrancar.
  const updater2 = new AutoUpdater({ checker, current: '0.99.0', platform: 'win32',
    downloadDir: join(dir, 'updates'), rootDir: dir,
    statePath: join(dir, 'updates', 'state.json') });
  assert.equal(updater2.lastResult.ok, true);
  assert.equal(updater2.lastResult.to, '0.99.0');
  assert.match(updater2.lastResult.message, /se actualizó solo/);
});

test('auto: apagada, servidor y demo no instalan', async () => {
  for (const opts of [{ auto: false }, { publicMode: true }, { demo: true }]) {
    const { checker, scheduler, spawns } = setup(opts);
    const info = await checker.check({ force: true });
    const decision = await scheduler.maybeUpdate(info);
    assert.equal(decision.action, 'skip', JSON.stringify(opts));
    assert.equal(spawns.length, 0);
  }
});

test('auto: checksum malo no ejecuta nada y reintenta acotado sin loop', async () => {
  let nowMs = Date.now();
  const { checker, scheduler, spawns, updater } = setup({
    sums: `${'0'.repeat(64)}  DeckKNJ-Setup.exe\n`, now: () => nowMs });
  const info = await checker.check({ force: true });
  let decision = await scheduler.maybeUpdate(info);
  assert.equal(decision.action, 'retry');
  assert.equal(spawns.length, 0, 'checksum malo: nada se ejecuta');
  assert.equal(updater.attemptsFor('0.99.0').count, 1);
  assert.match(updater.attemptsFor('0.99.0').error, /Checksum/);
  // Dentro del backoff no reintenta.
  decision = await scheduler.maybeUpdate(info);
  assert.equal(decision.reason, 'esperando-backoff');
  assert.equal(updater.attemptsFor('0.99.0').count, 1);
  // Pasado el backoff: intentos 2 y 3, después se detiene.
  nowMs += 16 * 60_000;
  await scheduler.maybeUpdate(info);
  assert.equal(updater.attemptsFor('0.99.0').count, 2);
  nowMs += 61 * 60_000;
  await scheduler.maybeUpdate(info);
  assert.equal(updater.attemptsFor('0.99.0').count, 3);
  nowMs += 24 * 3600_000;
  decision = await scheduler.maybeUpdate(info);
  assert.equal(decision.reason, 'intentos-agotados');
  assert.equal(updater.attemptsFor('0.99.0').count, 3, 'sin loop');
  assert.equal(spawns.length, 0);
});

test('auto: control en curso espera sin gastar intento', async () => {
  let busy = true;
  const dir = tmp();
  const { fetchImpl } = mockFetch({ sums: `${sha256Hex(EXE)}  DeckKNJ-Setup.exe\n` });
  const checker = new UpdateChecker({ current: '0.28.0', fetchImpl });
  checker.running = true;
  const spawns = [];
  const updater = new AutoUpdater({ checker, current: '0.28.0', platform: 'win32',
    fetchImpl, downloadDir: join(dir, 'updates'), rootDir: dir,
    spawnImpl: (...a) => { spawns.push(a); return { unref() {} }; },
    statePath: join(dir, 'updates', 'state.json') });
  const timers = [];
  const scheduler = new AutoUpdateScheduler({ checker, updater,
    isBusy: () => busy, onRestart: () => {},
    setTimeoutImpl: (fn, ms) => { timers.push({ fn, ms }); return { unref() {} }; },
    clearTimeoutImpl: () => {} });
  const info = await checker.check({ force: true });
  const decision = await scheduler.maybeUpdate(info);
  assert.equal(decision.reason, 'control-en-curso');
  assert.equal(spawns.length, 0);
  assert.equal(updater.attemptsFor('0.99.0').count, 0);
  assert.equal(timers.length, 1);
  busy = false;
  timers[0].fn();
  for (let i = 0; i < 50 && !spawns.length; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(spawns.length, 1, 'al liberarse el control, instala');
});

test('auto: config persiste (panel > defecto, entorno manda)', () => {
  const normalized = normalizeConnectionSection('update',
    { enabled: true, auto: false, intervalHours: 2 }, {});
  assert.equal(normalized.ok, true);
  assert.equal(normalized.value.auto, false);
  const bad = normalizeConnectionSection('update', { auto: 'quizas' }, {});
  assert.equal(bad.ok, false);
  const def = resolveConnections({ env: {}, legacy: {}, panel: {} });
  assert.equal(def.effective.update.auto, true, 'automática por defecto');
  const panel = resolveConnections({ env: {}, legacy: {},
    panel: { update: { auto: false } } });
  assert.equal(panel.effective.update.auto, false);
  assert.equal(panel.sources.update.auto, 'panel');
  const env = resolveConnections({ env: { DECK_UPDATE_AUTO: '0' }, legacy: {},
    panel: { update: { auto: true } } });
  assert.equal(env.effective.update.auto, false, 'entorno manda');
  assert.equal(env.sources.update.auto, 'entorno');
});

test('auto: sin chequeo periódico en marcha no dispara (solo banner)', async () => {
  const { checker, scheduler, spawns } = setup();
  checker.running = false;
  const info = await checker.check({ force: true });
  const decision = await scheduler.maybeUpdate(info);
  assert.equal(decision.reason, 'sin-chequeo-periodico');
  assert.equal(spawns.length, 0);
});
