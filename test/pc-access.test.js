import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync,
  symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PC_LEVELS, PcAccessStore, SearchJobs, browseDir, createSearchManager,
  elevationInfo, fileMeta, levelAllows, listRoots, mimeFor, previewFile,
  resolvePcPath, systemSection, validateRegistryKey,
} from '../src/pc-access.js';

const isWin = process.platform === 'win32';
const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'deck-pc-'));
  mkdirSync(join(root, 'sub', 'profundo'), { recursive: true });
  writeFileSync(join(root, 'hola.txt'), 'hola mundo\nsegunda línea\n');
  writeFileSync(join(root, 'sub', 'profundo', 'informe-final.md'), '# Informe\n');
  writeFileSync(join(root, 'foto.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]));
  writeFileSync(join(root, 'doc.pdf'), Buffer.from('%PDF-1.7\nresto'));
  writeFileSync(join(root, 'datos.bin'), Buffer.from([1, 2, 0, 3, 4]));
  writeFileSync(join(root, 'disfrazado.txt'), Buffer.from([65, 0, 66]));
  writeFileSync(join(root, 'sinext'), 'texto sin extensión\n');
  if (!isWin) {
    symlinkSync(join(root, 'hola.txt'), join(root, 'enlace.txt'));
    symlinkSync(join(root, 'sub'), join(root, 'enlace-dir'));
  }
  return root;
}
const cleanup = (root) => rmSync(root, { recursive: true, force: true });

test('niveles: download > read > none', () => {
  assert.deepEqual(PC_LEVELS, ['none', 'read', 'download', 'control']);
  assert.equal(levelAllows('download', 'read'), true);
  assert.equal(levelAllows('download', 'download'), true);
  assert.equal(levelAllows('read', 'download'), false);
  assert.equal(levelAllows('read', 'read'), true);
  assert.equal(levelAllows('none', 'read'), false);
  assert.equal(levelAllows('inventado', 'read'), false);
  assert.equal(levelAllows('download', 'inventado'), false);
});

test('resolvePcPath: absolutas sí, relativas/NUL no, ~ y .. normalizados', () => {
  assert.deepEqual(resolvePcPath('/etc/../etc/hosts', { platform: 'linux' }),
    { ok: true, path: '/etc/hosts' });
  assert.equal(resolvePcPath('relativa/x', { platform: 'linux' }).status, 400);
  assert.equal(resolvePcPath('', { platform: 'linux' }).ok, false);
  assert.equal(resolvePcPath('/etc/\0x', { platform: 'linux' }).ok, false);
  assert.equal(resolvePcPath('~usuario/x', { platform: 'linux', home: '/home/j' }).ok, false);
  assert.equal(resolvePcPath('~/docs', { platform: 'linux', home: '/home/j' }).path,
    '/home/j/docs');
  assert.equal(resolvePcPath('C:\\Users\\..\\Windows', { platform: 'win32' }).path,
    'C:\\Windows');
  assert.equal(resolvePcPath('D:/datos/x.txt', { platform: 'win32' }).path,
    'D:\\datos\\x.txt');
  assert.equal(resolvePcPath('\\\\servidor\\recurso\\a\\..\\b', { platform: 'win32' }).path,
    '\\\\servidor\\recurso\\b');
  assert.equal(resolvePcPath('C:relativa', { platform: 'win32' }).ok, false);
  assert.equal(resolvePcPath('\\sin-unidad', { platform: 'win32' }).ok, false);
  assert.equal(resolvePcPath('~\\docs', { platform: 'win32', home: 'C:\\Users\\j' }).path,
    'C:\\Users\\j\\docs');
});

test('listRoots: unidades Windows existentes y raíz+home en Unix', () => {
  const win = listRoots({
    platform: 'win32',
    existsImpl: (p) => ['C:\\', 'D:\\'].includes(p),
  });
  assert.deepEqual(win.map((r) => r.path), ['C:\\', 'D:\\']);
  assert.equal(win[0].kind, 'drive');
  const unix = listRoots({ platform: 'linux', home: '/home/j' });
  assert.deepEqual(unix.map((r) => r.path), ['/', '/home/j']);
  assert.deepEqual(unix.map((r) => r.kind), ['root', 'home']);
});

test('browseDir fuera de home: carpetas primero, symlink, truncado, errores', async () => {
  const root = fixture();
  try {
    const r = await browseDir(root);
    assert.equal(r.ok, true);
    assert.equal(r.path, root);
    assert.ok(r.parent);
    assert.equal(r.entries[0].type, 'dir'); // sub primero
    const byName = Object.fromEntries(r.entries.map((e) => [e.name, e]));
    assert.equal(byName['hola.txt'].type, 'file');
    assert.ok(byName['hola.txt'].size > 0);
    assert.ok(byName['hola.txt'].modifiedAt);
    assert.match(byName['hola.txt'].mode, /^[0-7]{4}$/);
    assert.equal(byName['hola.txt'].readable, true);
    if (!isWin) {
      assert.equal(byName['enlace.txt'].type, 'symlink');
      assert.equal(byName['enlace.txt'].symlinkTarget, join(root, 'hola.txt'));
    }
    const limited = await browseDir(root, { limit: 2 });
    assert.equal(limited.entries.length, 2);
    assert.equal(limited.truncated, true);
    assert.equal(limited.total, r.total);
    assert.equal((await browseDir(join(root, 'no-existe'))).status, 404);
    assert.equal((await browseDir(join(root, 'hola.txt'))).status, 400);
    assert.equal((await browseDir('relativa')).status, 400);
  } finally { cleanup(root); }
});

test('browseDir denegado por el SO: 403 sin-permiso-sistema con hint', {
  skip: isWin || isRoot ? 'requiere Unix sin root' : false,
}, async () => {
  const root = fixture();
  const locked = join(root, 'cerrada');
  mkdirSync(locked);
  writeFileSync(join(locked, 'secreto.txt'), 'x');
  chmodSync(locked, 0o000);
  try {
    const r = await browseDir(locked);
    assert.equal(r.ok, false);
    assert.equal(r.status, 403);
    assert.equal(r.code, 'sin-permiso-sistema');
    assert.match(r.error, /Sin permiso del sistema/);
    assert.match(r.hint, /sudo|administrador|Acceso total/);
    const p = await previewFile(join(locked, 'secreto.txt'));
    assert.equal(p.status, 403);
  } finally {
    chmodSync(locked, 0o755);
    cleanup(root);
  }
});

test('previewFile: texto/imagen/pdf/binario por extensión y sniff NUL', async () => {
  const root = fixture();
  try {
    const txt = await previewFile(join(root, 'hola.txt'));
    assert.equal(txt.kind, 'text');
    assert.match(txt.text, /hola mundo/);
    assert.equal(txt.truncated, false);
    assert.equal(txt.mime, 'text/plain');
    const cut = await previewFile(join(root, 'hola.txt'), { maxBytes: 4 });
    assert.equal(cut.text, 'hola');
    assert.equal(cut.truncated, true);
    const img = await previewFile(join(root, 'foto.png'));
    assert.equal(img.kind, 'image');
    assert.equal(img.mime, 'image/png');
    assert.equal(img.text, undefined);
    const pdf = await previewFile(join(root, 'doc.pdf'));
    assert.equal(pdf.kind, 'pdf');
    assert.equal(pdf.text, undefined);
    assert.equal((await previewFile(join(root, 'datos.bin'))).kind, 'binary');
    assert.equal((await previewFile(join(root, 'disfrazado.txt'))).kind, 'binary');
    assert.equal((await previewFile(join(root, 'sinext'))).kind, 'text');
    assert.equal((await previewFile(join(root, 'sub'))).status, 400);
    assert.equal((await previewFile(join(root, 'nope.txt'))).status, 404);
  } finally { cleanup(root); }
});

test('fileMeta y mimeFor', async () => {
  const root = fixture();
  try {
    const meta = await fileMeta(join(root, 'foto.png'));
    assert.equal(meta.ok, true);
    assert.equal(meta.type, 'file');
    assert.equal(meta.kind, 'image');
    assert.equal(meta.mime, 'image/png');
    assert.equal(meta.name, 'foto.png');
    assert.ok(meta.size > 0 && meta.modifiedAt && meta.readable);
    const dir = await fileMeta(root);
    assert.equal(dir.type, 'dir');
    assert.equal(dir.size, null);
    assert.equal((await fileMeta(join(root, 'nope'))).status, 404);
    assert.equal(mimeFor('a/b.JSON'), 'application/json');
    assert.equal(mimeFor('x.desconocido'), 'application/octet-stream');
  } finally { cleanup(root); }
});

test('búsqueda: encuentra anidado, no sigue symlink de carpeta, acota y cancela', async () => {
  const root = fixture();
  const outside = mkdtempSync(join(tmpdir(), 'deck-pc-out-'));
  try {
    writeFileSync(join(outside, 'informe-secreto.txt'), 'x');
    if (!isWin) symlinkSync(outside, join(root, 'atajo'));
    const jobs = createSearchManager();
    assert.equal(jobs.start({ root, query: '  ' }).ok, false);
    assert.equal(jobs.start({ root: join(root, 'nope'), query: 'x' }).status, 404);
    const started = jobs.start({ root, query: 'INFORME' });
    assert.equal(started.status, 'running');
    const done = await jobs.wait(started.id);
    assert.equal(done.status, 'done');
    assert.deepEqual(done.results.map((r) => r.name), ['informe-final.md']);
    assert.ok(done.visited >= done.found && done.current);
    // Acotada por resultados
    for (let i = 0; i < 6; i += 1) writeFileSync(join(root, `rep-${i}.txt`), 'x');
    const capped = await jobs.wait(
      jobs.start({ root, query: 'rep-', maxResults: 3 }).id);
    assert.equal(capped.found, 3);
    assert.equal(capped.truncated, true);
    assert.equal(capped.truncatedReason, 'maxResults');
    // Acotada por visitados
    const visitedCap = await jobs.wait(
      jobs.start({ root, query: 'zzz-no-esta', maxVisited: 2 }).id);
    assert.equal(visitedCap.truncated, true);
    assert.equal(visitedCap.truncatedReason, 'maxVisited');
    // Cancelación inmediata
    const big = jobs.start({ root, query: 'txt' });
    jobs.cancel(big.id);
    const cancelled = await jobs.wait(big.id);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(jobs.get('no-existe'), null);
    assert.equal(jobs.cancel('no-existe'), null);
    assert.ok(new SearchJobs() instanceof SearchJobs);
  } finally { cleanup(root); cleanup(outside); }
});

test('PcAccessStore: niveles, auditoría cap 500, forget, persistencia 0600', () => {
  const dir = mkdtempSync(join(tmpdir(), 'deck-pc-store-'));
  try {
    const store = new PcAccessStore(dir);
    assert.equal(store.levelFor('tel-1'), 'none'); // default
    assert.equal(store.showEnvValues, false);
    assert.equal(store.setLevel('tel-1', 'inventado').ok, false);
    assert.equal(store.setLevel('', 'read').ok, false);
    assert.deepEqual(store.setLevel('tel-1', 'download'),
      { ok: true, deviceId: 'tel-1', level: 'download' });
    assert.equal(store.setShowEnvValues(true).showEnvValues, true);
    store.record({
      who: 'Jorge', deviceId: 'tel-1', action: 'browse',
      target: '/etc', ok: true, detail: 'token=abc123secreto',
    });
    const [entry] = store.audit(10);
    assert.equal(entry.action, 'browse');
    assert.equal(entry.target, '/etc');
    assert.ok(entry.at);
    assert.doesNotMatch(entry.detail, /abc123secreto/); // redactado
    for (let i = 0; i < 505; i += 1) {
      store.record({ who: 'x', action: 'browse', target: `/f${i}`, ok: true });
    }
    assert.equal(store.audit(500).length, 500);
    assert.equal(store.audit(1)[0].target, '/f504'); // más nuevo primero
    // Persistencia + reload en otra instancia
    const again = new PcAccessStore(dir);
    assert.equal(again.levelFor('tel-1'), 'download');
    assert.equal(again.showEnvValues, true);
    assert.equal(again.audit(500).length, 500);
    if (!isWin) assert.equal(statSync(again.path).mode & 0o777, 0o600);
    const view = again.view([{ id: 'tel-1', name: 'Teléfono' }, { id: 'tel-2', name: 'Tablet' }]);
    assert.deepEqual(view.devices.map((d) => d.level), ['download', 'none']);
    assert.equal(view.showEnvValues, true);
    assert.deepEqual(view.levels, PC_LEVELS);
    // forget: saca el permiso, conserva auditoría
    assert.equal(again.forgetDevice('tel-1').forgotten, true);
    assert.equal(again.levelFor('tel-1'), 'none');
    assert.ok(again.audit(1).length === 1);
    again.reload();
    assert.equal(again.levelFor('tel-1'), 'none');
    assert.ok(existsSync(join(dir, 'pc-access.json')));
  } finally { cleanup(dir); }
});

test('systemSection env: sensible enmascarado salvo showEnvValues', async () => {
  const env = {
    PATH: '/usr/bin', MI_API_KEY: 'secreto', NORMAL: 'visible',
    ALL_PROXY: 'http://user:clave@proxy:3128',
  };
  const masked = await systemSection('env', { platform: 'linux', env });
  assert.equal(masked.ok, true);
  const byName = Object.fromEntries(masked.items.map((i) => [i.name, i]));
  assert.equal(byName.MI_API_KEY.value, '••••••');
  assert.equal(byName.MI_API_KEY.masked, true);
  assert.equal(byName.NORMAL.value, 'visible');
  assert.equal(byName.ALL_PROXY.value, '••••••'); // credencial en la URL
  assert.match(masked.note, /agente/);
  const shown = await systemSection('env', { platform: 'linux', env, showEnvValues: true });
  assert.equal(shown.items.find((i) => i.name === 'MI_API_KEY').value, 'secreto');
  assert.equal((await systemSection('inventada', { platform: 'linux' })).ok, false);
});

test('systemSection processes con exec falso (Windows JSON y Linux ps)', async () => {
  const seen = [];
  const winExec = async (cmd, args) => {
    seen.push([cmd, args]);
    return {
      ok: true,
      stdout: JSON.stringify([{ pid: 123, name: 'chrome.exe', workingSetMB: 500 }]),
    };
  };
  const win = await systemSection('processes', { platform: 'win32', execImpl: winExec });
  assert.equal(win.ok, true);
  assert.equal(win.items[0].name, 'chrome.exe');
  assert.equal(seen[0][0], 'powershell.exe');
  assert.match(seen[0][1].join(' '), /Win32_Process/);

  const linuxExec = async (cmd) => {
    assert.equal(cmd, 'ps');
    return {
      ok: true,
      stdout: '  1     0 root      0.1  0.2  12000 1-02:03:04 /sbin/init splash\n'
        + ' 42     1 jorge     5.0  2.0 900000    01:02:03 /usr/bin/node src/agent.js\n',
    };
  };
  const linux = await systemSection('processes', { platform: 'linux', execImpl: linuxExec });
  assert.equal(linux.ok, true);
  assert.equal(linux.items[0].pid, 42); // ordenado por memoria
  assert.equal(linux.items[0].name, 'node');
  assert.equal(linux.items[0].user, 'jorge');

  const failing = await systemSection('processes', {
    platform: 'linux',
    execImpl: async () => { throw new Error('boom'); },
  });
  assert.equal(failing.ok, false);
  assert.match(failing.error, /boom/);
});

test('systemSection installed Linux: dpkg y fallback rpm', async () => {
  const dpkg = await systemSection('installed', {
    platform: 'linux',
    execImpl: async (cmd) => (cmd === 'dpkg-query'
      ? { ok: true, stdout: 'bash\t5.2\tamd64\ncoreutils\t9.4\tamd64\n' }
      : { ok: false, error: 'no' }),
  });
  assert.deepEqual(dpkg.items.map((i) => i.name), ['bash', 'coreutils']);
  const rpm = await systemSection('installed', {
    platform: 'linux',
    execImpl: async (cmd) => (cmd === 'rpm'
      ? { ok: true, stdout: 'bash\t5.2-1\tx86_64\n' }
      : { ok: false, error: 'sin dpkg' }),
  });
  assert.equal(rpm.items[0].version, '5.2-1');
});

test('systemSection Linux: parseo systemctl, ss y df con exec falso', async () => {
  const outputs = {
    systemctl: 'ssh.service loaded active running OpenBSD Secure Shell server\n'
      + 'cron.service loaded inactive dead Regular background program\n',
    ss: 'Netid State Recv-Q Send-Q Local Address:Port Peer Address:Port Process\n'
      + 'tcp LISTEN 0 4096 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=900,fd=3))\n'
      + 'udp UNCONN 0 0 127.0.0.53%lo:53 0.0.0.0:*\n',
    df: 'Filesystem 1024-blocks Used Available Capacity Mounted on\n'
      + '/dev/sda1 100000000 40000000 60000000 40% /\n',
    lsblk: JSON.stringify({ blockdevices: [{ name: 'sda', size: '100G', type: 'disk' }] }),
  };
  const execImpl = async (cmd) => (outputs[cmd]
    ? { ok: true, stdout: outputs[cmd] } : { ok: false, error: 'no' });
  const services = await systemSection('services', { platform: 'linux', execImpl });
  assert.equal(services.items[0].name, 'ssh.service');
  assert.equal(services.items[0].status, 'active');
  const network = await systemSection('network', { platform: 'linux', execImpl });
  assert.equal(network.items[0].protocol, 'TCP');
  assert.equal(network.items[0].localPort, 22);
  assert.match(network.items[0].process, /sshd/);
  assert.ok(Array.isArray(network.interfaces));
  const disks = await systemSection('disks', { platform: 'linux', execImpl });
  assert.equal(disks.items[0].mount, '/');
  assert.equal(disks.items[0].usedPercent, 40);
  assert.equal(disks.blockDevices[0].name, 'sda');
});

test('registro: validación, inyección rechazada, clave por env (no en el script)', async () => {
  assert.equal(validateRegistryKey('HKLM\\SOFTWARE\\Microsoft').ok, true);
  assert.equal(validateRegistryKey('hklm\\SOFTWARE').key, 'HKLM\\SOFTWARE');
  for (const bad of ['HKXX\\SOFTWARE', 'HKLM\\SOFTWARE"; Remove-Item C:\\',
    'HKLM\\SOFTWARE\\*', 'HKLM\\$(calc)', 'SOFTWARE\\Microsoft', '', 'HKLM\\a|b']) {
    assert.equal(validateRegistryKey(bad).ok, false, bad);
  }
  let calls = 0;
  const execImpl = async (cmd, args, opts) => {
    calls += 1;
    assert.equal(cmd, 'powershell.exe');
    assert.equal(opts.env.DECK_KNJ_REG_KEY, 'HKLM\\SOFTWARE\\DeckKNJ');
    assert.doesNotMatch(args.join(' '), /DeckKNJ/); // nunca interpolada
    return {
      ok: true,
      stdout: JSON.stringify({
        key: 'HKLM\\SOFTWARE\\DeckKNJ',
        values: [{ name: 'Version', type: 'String', value: '0.24.0' }],
        subkeys: ['Sub'],
      }),
    };
  };
  const ok = await systemSection('registry', {
    platform: 'win32', execImpl, registryKey: 'HKLM\\SOFTWARE\\DeckKNJ',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.items[0].value, '0.24.0');
  assert.deepEqual(ok.subkeys, ['Sub']);
  const injected = await systemSection('registry', {
    platform: 'win32', execImpl, registryKey: 'HKLM\\SOFTWARE"; calc; "',
  });
  assert.equal(injected.ok, false);
  assert.equal(calls, 1); // la inyección ni llegó a ejecutar
  const linux = await systemSection('registry', { platform: 'linux', execImpl });
  assert.equal(linux.ok, false);
  assert.match(linux.error, /solo existe en Windows/);
  assert.equal(calls, 1);
});

test('elevationInfo: Windows falso, Unix uid 0 y uid común', async () => {
  const win = await elevationInfo({
    platform: 'win32',
    execImpl: async () => ({
      ok: true, stdout: JSON.stringify({ elevated: true, user: 'PC\\Jorge' }),
    }),
  });
  assert.equal(win.elevated, true);
  assert.equal(win.user, 'PC\\Jorge');
  const winNo = await elevationInfo({
    platform: 'win32',
    execImpl: async () => ({ ok: false, error: 'sin powershell' }),
  });
  assert.equal(winNo.elevated, null);
  assert.match(winNo.hint, /administrador/);
  const root = await elevationInfo({ platform: 'linux', getuid: () => 0, env: { USER: 'root' } });
  assert.equal(root.elevated, true);
  const user = await elevationInfo({ platform: 'linux', getuid: () => 1000, env: { USER: 'jorge' } });
  assert.equal(user.elevated, false);
  assert.equal(user.user, 'jorge');
  assert.match(user.hint, /sudo/);
});
