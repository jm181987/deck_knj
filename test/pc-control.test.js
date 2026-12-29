// v0.27.1: control de PC (finalizar procesos, abrir/desinstalar
// programas) + tarjetas de rendimiento. Todo con spawn/exec inyectados:
// no se mata ni desinstala nada real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  UninstallJobs, isCriticalProcess, isProtectedProgram, killProcess,
  listPrograms, openPathOnPc, openProgram, parseDesktopEntry,
  parseWindowsCommandLine, planWindowsUninstall, processDescendants,
  publicProgram, resolveWindowsOpenTarget,
} from '../src/pc-control.js';
import { PC_LEVELS, levelAllows } from '../src/pc-access.js';
import { pingLossPercent } from '../src/pc-live.js';
import { createAgent } from '../src/agent.js';
import { TEMPLATES, TEMPLATE_META } from '../src/config.js';
import { WIDGETS } from '../src/widgets.js';

test('v0.27.1 niveles: control > download > read > none', () => {
  assert.deepEqual(PC_LEVELS, ['none', 'read', 'download', 'control']);
  assert.equal(levelAllows('control', 'download'), true);
  assert.equal(levelAllows('control', 'control'), true);
  assert.equal(levelAllows('download', 'control'), false);
  assert.equal(levelAllows('read', 'control'), false);
});

test('v0.27.1 parseo UninstallString y plan MSI/exe/script', () => {
  assert.deepEqual(
    parseWindowsCommandLine('"C:\\Program Files\\App\\unins000.exe" /SILENT'),
    ['C:\\Program Files\\App\\unins000.exe', '/SILENT']);
  assert.deepEqual(parseWindowsCommandLine('MsiExec.exe /I{11111111-2222-3333-4444-555555555555}'),
    ['MsiExec.exe', '/I{11111111-2222-3333-4444-555555555555}']);
  assert.equal(parseWindowsCommandLine('"sin cerrar'), null);
  const msi = planWindowsUninstall({
    uninstallString: 'MsiExec.exe /I{11111111-2222-3333-4444-555555555555}',
  });
  assert.deepEqual(msi, { ok: true, cmd: 'msiexec.exe',
    args: ['/X', '{11111111-2222-3333-4444-555555555555}'], msi: true });
  const msiSilent = planWindowsUninstall({
    uninstallString: 'MsiExec.exe /X{11111111-2222-3333-4444-555555555555}',
  }, { silent: true });
  assert.deepEqual(msiSilent.args,
    ['/X', '{11111111-2222-3333-4444-555555555555}', '/qn', '/norestart']);
  const exe = planWindowsUninstall({
    uninstallString: '"C:\\Apps\\Foo\\uninstall.exe" /remove',
  });
  assert.equal(exe.cmd, 'C:\\Apps\\Foo\\uninstall.exe');
  assert.deepEqual(exe.args, ['/remove']);
  // Silencioso sin QuietUninstallString: rechazado, no inventado.
  const noSilent = planWindowsUninstall({
    uninstallString: '"C:\\Apps\\Foo\\uninstall.exe"',
  }, { silent: true });
  assert.equal(noSilent.ok, false);
  assert.equal(noSilent.code, 'sin-silencioso');
  const quiet = planWindowsUninstall({
    uninstallString: '"C:\\Apps\\Foo\\uninstall.exe"',
    quietUninstallString: '"C:\\Apps\\Foo\\uninstall.exe" /S',
  }, { silent: true });
  assert.deepEqual(quiet.args, ['/S']);
  // Scripts y rutas relativas: nunca.
  assert.equal(planWindowsUninstall({
    uninstallString: 'C:\\Apps\\Foo\\uninstall.bat',
  }).ok, false);
  assert.equal(planWindowsUninstall({
    uninstallString: 'uninstall.exe /S',
  }).ok, false);
  assert.equal(planWindowsUninstall({}).ok, false);
});

test('v0.27.1 procesos críticos y descendientes', () => {
  assert.equal(isCriticalProcess('lsass.exe', 'win32'), true);
  assert.equal(isCriticalProcess('chrome.exe', 'win32'), false);
  assert.equal(isCriticalProcess('systemd', 'linux'), true);
  assert.equal(isCriticalProcess('[kworker/0:1H]', 'linux'), true);
  assert.equal(isCriticalProcess('WindowServer', 'darwin'), true);
  const items = [
    { pid: 10, ppid: 1 }, { pid: 11, ppid: 10 }, { pid: 12, ppid: 11 },
    { pid: 13, ppid: 1 },
  ];
  assert.deepEqual(processDescendants(items, 10).sort(), [11, 12]);
});

test('v0.27.1 finalizar: confirmación, protección, nombre y árbol', async () => {
  const calls = [];
  const execImpl = async (cmd, args) => {
    calls.push([cmd, args]);
    return { ok: true, stdout: '' };
  };
  const items = [
    { pid: 100, ppid: 1, name: 'chrome.exe' },
    { pid: 101, ppid: 100, name: 'chrome.exe' },
    { pid: 4, ppid: 0, name: 'System' },
    { pid: 200, ppid: 1, name: 'lsass.exe' },
  ];
  const opts = { platform: 'win32', execImpl, selfPid: 999, processItems: items };
  // Sin confirmación no se ejecuta nada.
  let r = await killProcess({ pid: 100, name: 'chrome.exe' }, opts);
  assert.equal(r.ok, false); assert.equal(r.code, 'confirmacion-requerida');
  // Crítico y propio agente protegidos.
  r = await killProcess({ pid: 200, name: 'lsass.exe', confirm: true }, opts);
  assert.equal(r.code, 'proceso-protegido');
  r = await killProcess({ pid: 999, name: 'node.exe', confirm: true }, opts);
  assert.equal(r.code, 'proceso-protegido');
  // PID reciclado con otro nombre: no mata a otro.
  r = await killProcess({ pid: 100, name: 'firefox.exe', confirm: true }, opts);
  assert.equal(r.code, 'proceso-cambio');
  assert.equal(calls.length, 0);
  // Árbol forzado en Windows: taskkill /T /F sin shell.
  r = await killProcess({ pid: 100, name: 'chrome.exe', confirm: true, tree: true }, opts);
  assert.equal(r.ok, true);
  assert.deepEqual(calls, [['taskkill', ['/PID', '100', '/T', '/F']]]);
  assert.deepEqual(r.killed.sort(), [100, 101]);
  // Linux: SIGTERM sin forzar, hijos primero.
  calls.length = 0;
  r = await killProcess({ pid: 100, name: 'chrome', confirm: true, tree: true, force: false },
    { platform: 'linux', execImpl, selfPid: 999,
      processItems: [{ pid: 100, ppid: 1, name: 'chrome' },
        { pid: 101, ppid: 100, name: 'chrome' }] });
  assert.equal(r.ok, true);
  assert.deepEqual(calls, [['kill', ['-TERM', '101']], ['kill', ['-TERM', '100']]]);
  // Sin permiso del SO: error exacto + hint de elevación.
  r = await killProcess({ pid: 100, name: 'chrome.exe', confirm: true },
    { ...opts, execImpl: async () => ({ ok: false, error: 'ERROR: Access is denied.' }) });
  assert.equal(r.status, 403);
  assert.match(r.hint, /administrador/);
});

test('v0.27.1 programas Windows: catálogo público sin comandos, abrir y desinstalar', async () => {
  const registry = JSON.stringify([{
    name: 'Foo App', version: '1.2', publisher: 'Foo Inc',
    installLocation: 'C:\\Apps\\Foo', displayIcon: 'C:\\Apps\\Foo\\foo.exe,0',
    uninstallString: '"C:\\Apps\\Foo\\unins000.exe"',
    quietUninstallString: '"C:\\Apps\\Foo\\unins000.exe" /S',
    key: 'FooApp',
  }, {
    name: 'Microsoft Edge', version: '120', publisher: 'Microsoft',
    uninstallString: '"C:\\Edge\\setup.exe" --uninstall', key: 'Edge',
  }]);
  const execCalls = [];
  const execImpl = async (cmd, args) => {
    execCalls.push([cmd, args]);
    if (cmd === 'powershell.exe') return { ok: true, stdout: registry };
    return { ok: true, stdout: '' };
  };
  const existsImpl = (p) => p === 'C:\\Apps\\Foo\\foo.exe';
  const opts = { platform: 'win32', execImpl, existsImpl,
    readdirImpl: () => [], env: {} };
  const catalog = await listPrograms(opts);
  assert.equal(catalog.ok, true);
  assert.equal(catalog.programs.length, 2);
  const pub = catalog.programs.map((e) => publicProgram(e, opts));
  const foo = pub.find((p) => p.name === 'Foo App');
  assert.equal(foo.canOpen, true);
  assert.equal(foo.canUninstall, true);
  assert.equal(foo.silentAvailable, true);
  assert.ok(!('uninstallString' in foo), 'el comando no sale al panel');
  const edge = pub.find((p) => p.name === 'Microsoft Edge');
  assert.equal(edge.protected, true);
  assert.equal(edge.canUninstall, false);
  assert.equal(resolveWindowsOpenTarget(catalog.programs[0], opts),
    'C:\\Apps\\Foo\\foo.exe');
  // Abrir con spawn inyectado.
  const spawns = [];
  const spawnImpl = (cmd, args) => { spawns.push([cmd, args]); return { on() {}, unref() {} }; };
  let r = await openProgram({ id: foo.id }, { ...opts, spawnImpl });
  assert.equal(r.code, 'confirmacion-requerida');
  r = await openProgram({ id: foo.id, confirm: true }, { ...opts, spawnImpl });
  assert.equal(r.ok, true);
  assert.deepEqual(spawns, [['rundll32',
    ['url.dll,FileProtocolHandler', 'C:\\Apps\\Foo\\foo.exe']]]);
  // Desinstalar exige nombre exacto; silencioso solo si se elige.
  const jobs = new UninstallJobs({ platform: 'win32', execImpl, existsImpl });
  r = await jobs.start({ id: foo.id, confirmName: 'Foo' }, opts);
  assert.equal(r.code, 'confirmacion-nombre');
  r = await jobs.start({ id: edge.id, confirmName: 'Microsoft Edge' }, opts);
  assert.equal(r.code, 'programa-protegido');
  r = await jobs.start({ id: foo.id, confirmName: 'Foo App', silent: true }, opts);
  assert.equal(r.ok, true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const job = jobs.get(r.job.id);
  assert.equal(job.status, 'done');
  assert.ok(execCalls.some(([cmd, args]) =>
    cmd === 'C:\\Apps\\Foo\\unins000.exe' && args[0] === '/S'));
});

test('v0.27.1 programas Linux/macOS: .desktop, flatpak y papelera', async () => {
  const entry = parseDesktopEntry(
    '[Desktop Entry]\nName=Foo\nExec=/usr/bin/foo %U\nIcon=foo\nX-Flatpak=org.foo.App\n',
    '/usr/share/applications/foo.desktop');
  assert.equal(entry.name, 'Foo');
  assert.deepEqual(entry.execTokens, ['/usr/bin/foo']);
  assert.equal(entry.flatpakId, 'org.foo.App');
  assert.equal(isProtectedProgram(entry, 'linux'), false);
  assert.equal(isProtectedProgram({ name: 'bash' }, 'linux'), true);
  const catalog = await listPrograms({ platform: 'linux', home: '/home/x',
    readdirImpl: (dir) => (dir === '/usr/share/applications' ? ['foo.desktop'] : []),
    readFileImpl: () => '[Desktop Entry]\nName=Foo\nExec=foo\nX-Flatpak=org.foo.App\n' });
  assert.equal(catalog.programs.length, 1);
  const execCalls = [];
  const jobs = new UninstallJobs({ platform: 'linux',
    execImpl: async (cmd, args) => { execCalls.push([cmd, args]); return { ok: true, stdout: '' }; } });
  const r = await jobs.start(
    { id: catalog.programs[0].id, confirmName: 'Foo', silent: true },
    { readdirImpl: (dir) => (dir === '/usr/share/applications' ? ['foo.desktop'] : []),
      readFileImpl: () => '[Desktop Entry]\nName=Foo\nExec=foo\nX-Flatpak=org.foo.App\n',
      home: '/home/x' });
  assert.equal(r.ok, true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(execCalls, [['flatpak',
    ['uninstall', '--noninteractive', 'org.foo.App']]]);
  // macOS: desinstalar = papelera recuperable.
  const renames = [];
  const macJobs = new UninstallJobs({ platform: 'darwin', home: '/Users/x',
    existsImpl: () => false,
    renameImpl: (from, to) => renames.push([from, to]) });
  const macCatalog = await listPrograms({ platform: 'darwin', home: '/Users/x',
    readdirImpl: (dir) => (dir === '/Applications' ? ['Foo.app'] : []) });
  const mr = await macJobs.start(
    { id: macCatalog.programs[0].id, confirmName: 'Foo' },
    { readdirImpl: (dir) => (dir === '/Applications' ? ['Foo.app'] : []) });
  assert.equal(mr.ok, true);
  assert.deepEqual(renames, [['/Applications/Foo.app', '/Users/x/.Trash/Foo.app']]);
});

test('v0.27.1 abrir ruta: absoluta, confirmación y ejecutable con nombre', () => {
  const spawns = [];
  const spawnImpl = (cmd, args) => { spawns.push([cmd, args]); return { on() {}, unref() {} }; };
  const opts = { platform: 'linux', spawnImpl, existsImpl: () => true,
    statImpl: () => ({ isDirectory: () => false }) };
  assert.equal(openPathOnPc({ path: '/home/x/nota.txt' }, opts).code,
    'confirmacion-requerida');
  assert.equal(openPathOnPc({ path: 'relativa.txt', confirm: true }, opts).code,
    'ruta-invalida');
  assert.equal(openPathOnPc({ path: '/home/x/run.sh', confirm: true }, opts).code,
    'confirmacion-nombre');
  const ok = openPathOnPc({ path: '/home/x/nota.txt', confirm: true }, opts);
  assert.equal(ok.ok, true);
  assert.deepEqual(spawns, [['xdg-open', ['/home/x/nota.txt']]]);
});

test('v0.27.1 rendimiento: pérdida ping, widgets y plantilla', () => {
  assert.equal(pingLossPercent([]), null);
  assert.equal(pingLossPercent([{ ok: true }, { ok: true }]), 0);
  assert.equal(pingLossPercent([{ ok: true }, { ok: false },
    { ok: true }, { ok: false }]), 50);
  assert.equal(WIDGETS.length, 183);
  for (const id of ['perf-processor', 'perf-graphics', 'perf-memory', 'perf-network']) {
    assert.ok(WIDGETS.some((w) => w.id === id), id);
  }
  const page = TEMPLATES.rendimiento();
  assert.equal(page.name, 'Rendimiento');
  assert.deepEqual(page.widgets.map((w) => w.type),
    ['perf-processor', 'perf-graphics', 'perf-memory', 'perf-network']);
  assert.ok(TEMPLATE_META.some((t) => t.id === 'rendimiento'));
  assert.equal(TEMPLATE_META.length, Object.keys(TEMPLATES).length);
});

test('v0.27.1 agente: nivel control manda, público 403, auditoría', async () => {
  const spawns = [];
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-ctl-')),
    env: { PATH: process.env.PATH },
    pcPlatform: 'linux',
    pcExec: async (cmd) => {
      if (cmd === 'ps') {
        return { ok: true, stdout:
          '  100     1 jorge  1.0  0.5  1000 00:01 /usr/bin/foo\n' };
      }
      return { ok: true, stdout: '' };
    },
    pcSpawn: (cmd, args) => { spawns.push([cmd, args]); return { on() {}, unref() {} }; },
  });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  const req = async (path, { token, method = 'GET', body } = {}) => {
    const r = await fetch(base + path, { method,
      headers: { 'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try {
    const pair = (await req('/api/pair', { method: 'POST',
      body: { code: agent.auth.pairCode, name: 'Teléfono control' } })).body;
    // Sin nivel: control denegado aunque confirme.
    let r = await req('/api/pc/process/kill', { token: pair.token,
      method: 'POST', body: { pid: 100, name: 'foo', confirm: true } });
    assert.equal(r.status, 403);
    assert.equal(r.body.code, 'sin-permiso-dispositivo');
    // Download tampoco alcanza: hace falta control.
    await req(`/api/pc/permissions/${pair.deviceId}`,
      { method: 'PUT', body: { level: 'download' } });
    r = await req('/api/pc/process/kill', { token: pair.token,
      method: 'POST', body: { pid: 100, name: 'foo', confirm: true } });
    assert.equal(r.status, 403);
    // Con control: sin confirmación 400, con confirmación mata (mock).
    await req(`/api/pc/permissions/${pair.deviceId}`,
      { method: 'PUT', body: { level: 'control' } });
    const status = await req('/api/pc/status', { token: pair.token });
    assert.equal(status.body.canControl, true);
    r = await req('/api/pc/process/kill', { token: pair.token,
      method: 'POST', body: { pid: 100, name: 'foo' } });
    assert.equal(r.status, 400);
    r = await req('/api/pc/process/kill', { token: pair.token,
      method: 'POST', body: { pid: 100, name: 'foo', confirm: true } });
    assert.equal(r.body.ok, true);
    const perms = await req('/api/pc/permissions');
    assert.ok(perms.body.audit.some((a) => a.action === 'finalizar-proceso' && a.ok));
    assert.ok(perms.body.audit.some((a) => a.action === 'control-denegado'));
  } finally {
    agent.server.close();
  }
  // Público: nunca control del servidor.
  const pub = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-ctl-pub-')),
    publicMode: true, adminToken: 'token-admin-de-prueba',
  });
  await new Promise((r) => pub.server.listen(0, '127.0.0.1', r));
  try {
    const r = await fetch(
      `http://127.0.0.1:${pub.server.address().port}/api/pc/process/kill`,
      { method: 'POST',
        headers: { 'Content-Type': 'application/json',
          Authorization: 'Bearer token-admin-de-prueba' },
        body: JSON.stringify({ pid: 100, name: 'foo', confirm: true }) });
    assert.equal(r.status, 403);
  } finally {
    pub.server.close();
  }
});

test('v0.27.1 tarjetas de rendimiento: formato y datos honestos', async () => {
  const { perfCardHtml, fmtGB, fmtGBPair, areaPath } =
    await import('../public/js/pc-live.js');
  assert.equal(fmtGB(16e9), '16 GB');
  assert.equal(fmtGB(null), '—');
  assert.equal(fmtGBPair(8e9, 16e9), '8 GB / 16 GB');
  assert.equal(fmtGBPair(null, null), '— / —');
  assert.match(areaPath([0, 50, 100], 300, 90, 100).line, /^M/);
  assert.equal(areaPath([], 300, 90, 100).line, '');
  const sample = {
    cpu: { percent: 37.4, model: 'Intel Core i7' }, temperature: { celsius: 62 },
    gpu: { name: 'RTX 4070', percent: 55, temperatureC: 71, powerW: 180,
      memUsedMB: 4096, memTotalMB: 12288 },
    ram: { used: 10e9, total: 16e9, usedPercent: 62.5 },
    disks: [{ path: 'C:\\', usedPercent: 72 }, { path: 'D:\\', usedPercent: 40 }],
    uptimeSec: 90061,
    network: { rxRate: 2_500_000, txRate: 500_000,
      ping: { host: '1.1.1.1', ok: true, ms: 12, lossPercent: 5 } },
  };
  const hist = { series: { cpu: [10, 37], gpu: [20, 55], rx: [100, 2_500_000], tx: [50, 500_000] } };
  assert.match(perfCardHtml('processor', sample, hist), /PROCESSOR[\s\S]*37[\s\S]*62°C/);
  assert.match(perfCardHtml('graphics', sample, hist), /GRAPHICS[\s\S]*71°C · 180 W/);
  const mem = perfCardHtml('memory', sample, hist);
  assert.match(mem, /10 GB \/ 16 GB/);
  assert.match(mem, /C:[\s\S]*72%/);
  assert.match(mem, /D:[\s\S]*40%/);
  assert.match(perfCardHtml('network', sample, hist), /Ping 12 ms · (pérdida|loss) 5%/);
  // Sin datos del SO: — honesto, nada inventado.
  const empty = { cpu: {}, gpu: null, ram: {}, disks: [], network: {} };
  assert.match(perfCardHtml('processor', empty, { series: {} }), /—[\s\S]*—°C/);
  assert.match(perfCardHtml('graphics', empty, { series: {} }), /(Sin GPU legible|No readable GPU)/);
  assert.match(perfCardHtml('network', empty, { series: {} }), /Ping —/);
});

test('v0.27.1 regresión: Rendimiento primera y nivel +Control obvio', async () => {
  const { readFileSync } = await import('node:fs');
  assert.equal(TEMPLATE_META[0].id, 'rendimiento');
  const pc = readFileSync(new URL('../public/js/pc-access.js', import.meta.url), 'utf8');
  assert.match(pc, /data-level-btn/);
  assert.match(pc, /'\+Control'/);
  assert.match(pc, /localhost:8766\/editor/);
  assert.match(pc, /ya tiene control total/);
  assert.doesNotMatch(pc, /<select class="pcx-level"/);
  const editor = readFileSync(new URL('../public/js/editor.js', import.meta.url), 'utf8');
  assert.match(editor, /template-search/);
  assert.match(editor, /rendimiento performance cpu gpu/);
});
