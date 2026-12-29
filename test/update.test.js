import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent } from '../src/agent.js';
import {
  AutoUpdater, UpdateChecker, evaluateRelease, isAllowedAssetUrl,
  parseSha256Sums, pickUpdateAsset, sha256Hex, updateConfigFromEnv,
} from '../src/update.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'deck-update-'));
const DL = 'https://github.com/jm181987/deck_knj/releases/download/v0.99.0/';
const EXE = Buffer.from('instalador-falso-deck-knj');
const releaseJson = ({ sums = null, exeSize = EXE.length, assets = null } = {}) => ({
  tag_name: 'v0.99.0',
  html_url: 'https://github.com/jm181987/deck_knj/releases/tag/v0.99.0',
  assets: assets ?? [
    { name: 'DeckKNJ-Setup.exe', browser_download_url: `${DL}DeckKNJ-Setup.exe`, size: exeSize },
    { name: 'DeckKNJ.apk', browser_download_url: `${DL}DeckKNJ.apk`, size: 10 },
    { name: 'deck-knj-0.99.0-linux.tar.gz', browser_download_url: `${DL}deck-knj-0.99.0-linux.tar.gz`, size: 9 },
    ...(sums === null ? [] : [{
      name: 'SHA256SUMS.txt', browser_download_url: `${DL}SHA256SUMS.txt`,
      size: Buffer.byteLength(sums),
    }]),
  ],
});

// Fetch mock: API de releases + descargas de assets, contando llamadas.
function mockFetch({ release = releaseJson(), downloads = {} } = {}) {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push([url, opts]);
    if (String(url).includes('api.github.com')) {
      if (opts.headers?.['If-None-Match'] === '"etag-1"') {
        return { status: 304, ok: false, headers: { get: () => '"etag-1"' } };
      }
      return { status: 200, ok: true,
        headers: { get: (h) => (h === 'etag' ? '"etag-1"' : null) },
        json: async () => release };
    }
    const name = String(url).split('/').pop();
    const buf = downloads[name];
    if (!buf) return { status: 404, ok: false, arrayBuffer: async () => new ArrayBuffer(0) };
    return { status: 200, ok: true,
      arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) };
  };
  return { fetchImpl, calls };
}

const checkerWith = (fetchImpl, current = '0.15.1') =>
  new UpdateChecker({ current, fetchImpl });

test('update: hay/no hay actualización, alias es y assets saneados', async () => {
  const { fetchImpl } = mockFetch();
  const r = await checkerWith(fetchImpl).check();
  assert.equal(r.actual, '0.15.1');
  assert.equal(r.ultima, '0.99.0');
  assert.equal(r.hayActualizacion, true);
  assert.equal(r.updateAvailable, true);
  assert.equal(r.assets.length, 3);
  assert.equal(pickUpdateAsset(r.assets, 'win32').name, 'DeckKNJ-Setup.exe');
  assert.equal(pickUpdateAsset(r.assets, 'android').name, 'DeckKNJ.apk');
  const alDia = await checkerWith(fetchImpl, '0.99.0').check();
  assert.equal(alDia.hayActualizacion, false);
  // Assets/página fuera de la allowlist se descartan.
  const evil = evaluateRelease('0.15.1', {
    tag_name: 'v0.99.0', html_url: 'https://example.test/release',
    assets: [
      { name: 'DeckKNJ-Setup.exe', browser_download_url: 'https://example.test/DeckKNJ-Setup.exe', size: 1 },
      { name: '../DeckKNJ-Setup.exe', browser_download_url: `${DL}DeckKNJ-Setup.exe`, size: 1 },
    ],
  });
  assert.equal(evil.url, 'https://github.com/jm181987/deck_knj/releases');
  assert.deepEqual(evil.assets, []);
  assert.equal(isAllowedAssetUrl(`${DL}DeckKNJ-Setup.exe`), true);
  assert.equal(isAllowedAssetUrl('https://github.com/otro/repo/releases/download/v1/x.exe'), false);
});

test('update: ETag/caché, intervalo mínimo 1 h y desactivable por env', async () => {
  const { fetchImpl, calls } = mockFetch();
  const checker = checkerWith(fetchImpl);
  await checker.check();
  await checker.check(); // caché: no vuelve a la red
  assert.equal(calls.length, 1);
  const r = await checker.check({ force: true }); // If-None-Match -> 304
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1].headers['If-None-Match'], '"etag-1"');
  assert.equal(r.ultima, '0.99.0');
  assert.deepEqual(updateConfigFromEnv({}), { enabled: true, auto: true, intervalMs: 6 * 3600_000 });
  assert.equal(updateConfigFromEnv({ DECK_UPDATE_AUTO: '0' }).auto, false);
  assert.equal(updateConfigFromEnv({ DECK_UPDATE_CHECK: '0' }).enabled, false);
  assert.equal(updateConfigFromEnv({ DECK_UPDATE_INTERVAL_HOURS: '0.1' }).intervalMs, 3600_000);
  const off = new UpdateChecker({ current: '0.15.1', enabled: false,
    fetchImpl: async () => { throw new Error('no debe llamar'); } });
  const ro = await off.check();
  assert.equal(ro.enabled, false);
  assert.equal(ro.hayActualizacion, false);
});

test('update Windows: checksum OK instala en silencio; malo no ejecuta', async () => {
  const sums = `${sha256Hex(EXE)}  DeckKNJ-Setup.exe\n`;
  const okMock = mockFetch({ release: releaseJson({ sums }),
    downloads: { 'DeckKNJ-Setup.exe': EXE, 'SHA256SUMS.txt': Buffer.from(sums) } });
  const spawns = [];
  const updater = new AutoUpdater({
    checker: checkerWith(okMock.fetchImpl), current: '0.15.1', platform: 'win32',
    fetchImpl: okMock.fetchImpl, downloadDir: tmp(), rootDir: tmp(),
    spawnImpl: (cmd, args, opts) => { spawns.push([cmd, args, opts]); return { unref() {} }; },
  });
  const r = await updater.apply();
  assert.equal(r.ok, true);
  assert.equal(r.verified, 'sha256');
  assert.equal(r.restartAgent, true);
  assert.equal(spawns.length, 1);
  assert.deepEqual(spawns[0][1],
    ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CLOSEAPPLICATIONS']);
  assert.ok(existsSync(spawns[0][0]));

  const badSums = `${'0'.repeat(64)}  DeckKNJ-Setup.exe\n`;
  const badMock = mockFetch({ release: releaseJson({ sums: badSums }),
    downloads: { 'DeckKNJ-Setup.exe': EXE, 'SHA256SUMS.txt': Buffer.from(badSums) } });
  let badSpawns = 0;
  const bad = new AutoUpdater({
    checker: checkerWith(badMock.fetchImpl), current: '0.15.1', platform: 'win32',
    fetchImpl: badMock.fetchImpl, downloadDir: tmp(), rootDir: tmp(),
    spawnImpl: () => { badSpawns += 1; return { unref() {} }; },
  });
  const rb = await bad.apply();
  assert.equal(rb.ok, false);
  assert.match(rb.error, /Checksum SHA-256 no coincide/);
  assert.equal(badSpawns, 0);

  // Sin SHA256SUMS: tamaño + HTTPS, declarado; tamaño malo no ejecuta.
  const noSums = mockFetch({ downloads: { 'DeckKNJ-Setup.exe': EXE } });
  const spawns2 = [];
  const up2 = new AutoUpdater({
    checker: checkerWith(noSums.fetchImpl), current: '0.15.1', platform: 'win32',
    fetchImpl: noSums.fetchImpl, downloadDir: tmp(), rootDir: tmp(),
    spawnImpl: (cmd, args) => { spawns2.push([cmd, args]); return { unref() {} }; },
  });
  const r2 = await up2.apply();
  assert.equal(r2.ok, true);
  assert.equal(r2.verified, 'size-https');
  assert.match(r2.verifyNote, /no trae SHA256SUMS/);
  assert.equal(parseSha256Sums(sums).get('DeckKNJ-Setup.exe'), sha256Hex(EXE));
});

test('update: URL fuera de allowlist rechazada y público 403 sin descargar', async () => {
  const evilRelease = releaseJson({ assets: [{
    name: 'DeckKNJ-Setup.exe',
    browser_download_url: 'https://example.test/DeckKNJ-Setup.exe', size: EXE.length,
  }] });
  const evil = mockFetch({ release: evilRelease });
  let spawns = 0;
  const updater = new AutoUpdater({
    checker: checkerWith(evil.fetchImpl), current: '0.15.1', platform: 'win32',
    fetchImpl: evil.fetchImpl, downloadDir: tmp(), rootDir: tmp(),
    spawnImpl: () => { spawns += 1; return { unref() {} }; },
  });
  const r = await updater.apply();
  assert.equal(r.ok, false); // asset descartado: no hay instalador válido
  assert.equal(spawns, 0);
  await assert.rejects(() => updater.download('https://example.test/x.exe'),
    /allowlist/);

  const pub = mockFetch();
  const publicUpdater = new AutoUpdater({
    checker: checkerWith(pub.fetchImpl), current: '0.15.1', platform: 'win32',
    publicMode: true, fetchImpl: pub.fetchImpl, downloadDir: tmp(), rootDir: tmp(),
    spawnImpl: () => { spawns += 1; return { unref() {} }; },
  });
  const rp = await publicUpdater.apply();
  assert.equal(rp.status, 403);
  assert.match(rp.error, /Coolify.*deploy/);
  assert.equal(pub.calls.length, 0);
  assert.equal(spawns, 0);
});

test('update Linux: instala paquete verificado con backup y reinicia', async () => {
  const pkgBuf = Buffer.from('tar-falso');
  const sums = `${sha256Hex(pkgBuf)}  deck-knj-0.99.0-linux.tar.gz\n`;
  const mock = mockFetch({ release: releaseJson({ sums }),
    downloads: { 'deck-knj-0.99.0-linux.tar.gz': pkgBuf, 'SHA256SUMS.txt': Buffer.from(sums) } });
  const root = tmp();
  writeFileSync(join(root, 'package.json'),
    JSON.stringify({ name: 'deck-knj', version: '0.15.1' }));
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src', 'agent.js'), '// viejo');
  let restarted = false;
  const updater = new AutoUpdater({
    checker: checkerWith(mock.fetchImpl), current: '0.15.1', platform: 'linux',
    fetchImpl: mock.fetchImpl, downloadDir: tmp(), rootDir: root,
    execImpl: async (cmd, args) => {
      assert.equal(cmd, 'tar');
      const staging = args[args.indexOf('-C') + 1];
      const pkgDir = join(staging, 'deck-knj-linux');
      mkdirSync(join(pkgDir, 'src'), { recursive: true });
      writeFileSync(join(pkgDir, 'package.json'),
        JSON.stringify({ name: 'deck-knj', version: '0.99.0' }));
      writeFileSync(join(pkgDir, 'src', 'agent.js'), '// nuevo');
      return { ok: true, stdout: '' };
    },
    restartImpl: async () => {
      restarted = true;
      return { restarting: true, restartAgent: true, note: 'reinicia (mock).' };
    },
  });
  const r = await updater.apply();
  assert.equal(r.ok, true);
  assert.equal(r.verified, 'sha256');
  assert.equal(restarted, true);
  assert.equal(readFileSync(join(root, 'src', 'agent.js'), 'utf8'), '// nuevo');
  assert.equal(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version, '0.99.0');
  assert.equal(readFileSync(join(r.backupDir, 'src', 'agent.js'), 'utf8'), '// viejo');
});

async function startAgent(opts = {}) {
  const agent = createAgent({ dataDir: tmp(), ...opts });
  await new Promise((res) => agent.server.listen(0, '127.0.0.1', res));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  const call = async (path, { token, ...rest } = {}) => {
    const res = await fetch(base + path, {
      ...rest,
      headers: { 'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { agent, call, close: () => agent.server.close() };
}

test('API update: estado, apply solo admin local, público 403', async () => {
  const sums = `${sha256Hex(EXE)}  DeckKNJ-Setup.exe\n`;
  const mock = mockFetch({ release: releaseJson({ sums }),
    downloads: { 'DeckKNJ-Setup.exe': EXE, 'SHA256SUMS.txt': Buffer.from(sums) } });
  const spawns = [];
  let exited = false;
  const { agent, call, close } = await startAgent({
    updateFetch: mock.fetchImpl, controlPlatform: 'win32',
    updateSpawn: (cmd, args) => { spawns.push([cmd, args]); return { unref() {} }; },
    updateExit: () => { exited = true; },
  });
  try {
    let r = await call('/api/update'); // loopback = admin local
    assert.equal(r.body.hayActualizacion, true);
    assert.equal(r.body.canApply, true);
    assert.equal(r.body.asset.name, 'DeckKNJ-Setup.exe');
    // Dispositivo emparejado: ve el aviso, no puede aplicar.
    const pair = await call('/api/pair', { method: 'POST',
      body: JSON.stringify({ code: agent.auth.pairCode, name: 'Teléfono' }) });
    r = await call('/api/update', { token: pair.body.token });
    assert.equal(r.body.canApply, false);
    r = await call('/api/update/apply', { method: 'POST', token: pair.body.token, body: '{}' });
    assert.equal(r.status, 401);
    assert.equal(spawns.length, 0);
    r = await call('/api/update/apply', { method: 'POST', body: '{}' });
    assert.equal(r.body.ok, true);
    assert.equal(spawns.length, 1);
    await new Promise((res) => setTimeout(res, 800));
    assert.equal(exited, true);
  } finally { close(); }

  const pubMock = mockFetch();
  const pub = await startAgent({
    publicMode: true, adminToken: 'token-admin-de-prueba-123456',
    updateFetch: pubMock.fetchImpl, controlPlatform: 'win32',
    updateSpawn: () => { throw new Error('no debe ejecutar'); },
  });
  try {
    let r = await pub.call('/api/update',
      { token: 'token-admin-de-prueba-123456' });
    assert.equal(r.body.canApply, false);
    assert.match(r.body.applyBlockedReason, /Coolify|deploy/);
    r = await pub.call('/api/update/apply', { method: 'POST',
      token: 'token-admin-de-prueba-123456', body: '{}' });
    assert.equal(r.status, 403);
  } finally { pub.close(); }
});

test('update: banner con botón, Android chequea APK y versiones 0.20.0', () => {
  const i18n = readFileSync('public/js/i18n.js', 'utf8');
  assert.match(i18n, /Actualizar ahora/);
  assert.match(i18n, /\/api\/update\/apply/);
  assert.match(i18n, /canApply/);
  const main = readFileSync(
    'android/app/src/main/java/site/knjpro/deck/MainActivity.java', 'utf8');
  assert.match(main, /checkForUpdate/);
  assert.match(main, /ReleaseUpdate\.parse/);
  assert.match(main, /ACTION_VIEW/);
  const gradle = readFileSync('android/app/build.gradle', 'utf8');
  assert.match(gradle, /versionCode 28/);
  assert.match(gradle, /versionName "0\.28.0"/);
  assert.ok(existsSync('android/app/src/main/java/site/knjpro/deck/ReleaseUpdate.java'));
  assert.ok(existsSync('android/app/src/test/java/site/knjpro/deck/ReleaseUpdateTest.java'));
  const iss = readFileSync('installer/deck-knj.iss', 'utf8');
  assert.match(iss, /AppVersion=0\.28.0/);
  assert.doesNotMatch(iss, /skipifsilent/);
});
