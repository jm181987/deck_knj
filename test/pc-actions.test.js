import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PC_ACTIONS, findPcAction, pcActionCatalog, runPcAction,
  screenshotPath } from '../src/pc-actions.js';
import { createAgent } from '../src/agent.js';

const EXPECTED = ['pc-lock', 'pc-suspend', 'pc-shutdown', 'pc-restart',
  'pc-screenshot', 'pc-files', 'pc-notes', 'pc-calculator', 'pc-settings',
  'pc-task-manager', 'pc-show-desktop', 'pc-play-pause', 'pc-next',
  'pc-prev', 'pc-vol-up', 'pc-vol-down', 'pc-mute', 'pc-mic-mute'];

test('catálogo PC: 18 acciones integradas + allowlist, confirmación marcada', () => {
  assert.deepEqual(PC_ACTIONS.map((a) => a.id), EXPECTED);
  const cat = pcActionCatalog({ platform: 'win32', local: true,
    config: { actions: [{ id: 'abrir-knj', label: 'Abrir KNJ', type: 'url' }] } });
  assert.equal(cat.actions.length, 19);
  for (const a of cat.actions) {
    assert.ok(a.id && a.name && a.icon, a.id);
    assert.equal(typeof a.requiresConfirmacion, 'boolean');
    assert.equal(typeof a.disponible, 'boolean');
  }
  const byId = Object.fromEntries(cat.actions.map((a) => [a.id, a]));
  for (const id of ['pc-suspend', 'pc-shutdown', 'pc-restart']) {
    assert.equal(byId[id].requiresConfirmacion, true, id);
  }
  assert.equal(byId['pc-lock'].requiresConfirmacion, false);
  assert.equal(byId['abrir-knj'].source, 'allowlist');
  assert.ok(cat.actions.filter((a) => a.source === 'builtin')
    .every((a) => a.disponible), 'win32 local: todas disponibles');
  // En público ninguna integrada está disponible.
  const pub = pcActionCatalog({ platform: 'win32', local: false, config: {} });
  assert.ok(pub.actions.every((a) => !a.disponible));
});

test('validación: id desconocido y público 403 no ejecutan nada', async () => {
  let calls = 0;
  const execImpl = async () => { calls += 1; return { ok: true }; };
  const bad = await runPcAction('rm-rf', { local: true, platform: 'win32', execImpl });
  assert.equal(bad.ok, false); assert.equal(bad.status, 400);
  const pub = await runPcAction('pc-lock', { local: false, platform: 'win32', execImpl });
  assert.equal(pub.ok, false); assert.equal(pub.status, 403);
  assert.equal(calls, 0);
  assert.equal(findPcAction('pc-lock').name, 'Bloquear pantalla');
  assert.equal(findPcAction('shell'), null);
});

test('destructiva sin confirmación: 400 y no ejecuta; con confirm ejecuta', async () => {
  const seen = [];
  const execImpl = async (cmd, args) => { seen.push([cmd, args]); return { ok: true }; };
  for (const id of ['pc-suspend', 'pc-shutdown', 'pc-restart']) {
    const r = await runPcAction(id, { local: true, platform: 'win32', execImpl });
    assert.equal(r.ok, false, id);
    assert.equal(r.status, 400, id);
    assert.equal(r.requiresConfirmacion, true, id);
  }
  assert.equal(seen.length, 0);
  const ok = await runPcAction('pc-shutdown',
    { local: true, platform: 'win32', confirm: true, execImpl });
  assert.equal(ok.ok, true);
  assert.deepEqual(seen, [['shutdown.exe', ['/s', '/t', '0']]]);
});

test('comandos fijos por SO con mock (win32 prioritario, linux, darwin)', async () => {
  const run = async (id, platform, extra = {}) => {
    const seen = [];
    const r = await runPcAction(id, { local: true, platform, confirm: true,
      home: '/home/test', now: new Date(2026, 11, 26, 20, 51, 22),
      execImpl: async (cmd, args) => { seen.push([cmd, args]); return { ok: true }; },
      ...extra });
    assert.equal(r.ok, true, `${id}/${platform}: ${r.error || ''}`);
    return { r, seen };
  };
  assert.deepEqual((await run('pc-lock', 'win32')).seen,
    [['rundll32.exe', ['user32.dll,LockWorkStation']]]);
  assert.deepEqual((await run('pc-restart', 'win32')).seen,
    [['shutdown.exe', ['/r', '/t', '0']]]);
  assert.deepEqual((await run('pc-files', 'win32')).seen, [['explorer.exe', []]]);
  assert.deepEqual((await run('pc-notes', 'win32')).seen, [['notepad.exe', []]]);
  assert.deepEqual((await run('pc-calculator', 'win32')).seen, [['calc.exe', []]]);
  assert.deepEqual((await run('pc-settings', 'win32')).seen,
    [['explorer.exe', ['ms-settings:']]]);
  assert.deepEqual((await run('pc-task-manager', 'win32')).seen, [['taskmgr.exe', []]]);
  const mic = await run('pc-mic-mute', 'win32');
  assert.equal(mic.seen[0][0], 'powershell.exe');
  assert.match(mic.seen[0][1].join(' '), /audio-windows\.ps1/);
  assert.equal(mic.seen[0][1].at(-1), 'mic-mute-toggle');
  const shot = await run('pc-screenshot', 'win32');
  assert.match(shot.r.path, /Pictures[\\/]DeckKNJ-captura-20261226-205122\.png$/);
  assert.match(shot.r.label, /Captura guardada en/);
  assert.equal(shot.seen[0][1].at(-1), shot.r.path);
  assert.deepEqual((await run('pc-lock', 'linux')).seen,
    [['loginctl', ['lock-session']]]);
  assert.deepEqual((await run('pc-shutdown', 'linux')).seen,
    [['systemctl', ['poweroff']]]);
  assert.deepEqual((await run('pc-screenshot', 'darwin')).seen[0][0], 'screencapture');
  assert.deepEqual((await run('pc-files', 'darwin')).seen, [['open', ['/home/test']]]);
  // Alternativas linux: si el primero falta, prueba el siguiente.
  const seen = [];
  const alt = await runPcAction('pc-notes', { local: true, platform: 'linux',
    execImpl: async (cmd) => { seen.push(cmd);
      return cmd === 'gedit' ? { ok: true } : { ok: false, error: 'ENOENT' }; } });
  assert.equal(alt.ok, true);
  assert.deepEqual(seen, ['gnome-text-editor', 'gedit']);
  assert.match(screenshotPath({ home: '/h', now: new Date(2026, 0, 2, 3, 4, 5) }),
    /DeckKNJ-captura-20260102-030405\.png$/);
});

test('API: catálogo, ejecutar integrada, destructiva 400, público 403, allowlist intacta', async () => {
  const seen = [];
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-pc-')),
    controlPlatform: 'win32',
    controlExec: async (cmd, args) => { seen.push([cmd, args]); return { ok: true }; },
  });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  try {
    const cat = await fetch(base + '/api/actions/catalog').then((r) => r.json());
    assert.equal(cat.ok, true);
    assert.equal(cat.local, true);
    assert.ok(cat.actions.some((a) => a.id === 'pc-lock' && a.disponible));
    assert.ok(cat.actions.some((a) => a.id === 'abrir-knj' && a.source === 'allowlist'));
    const lock = await fetch(base + '/api/actions/pc-lock', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(lock.status, 200);
    const noConfirm = await fetch(base + '/api/actions/pc-shutdown', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(noConfirm.status, 400);
    assert.deepEqual(seen, [['rundll32.exe', ['user32.dll,LockWorkStation']]]);
    const bad = await fetch(base + '/api/actions/no-existe', { method: 'POST' });
    assert.equal(bad.status, 403); // allowlist de siempre
  } finally { agent.server.close(); }

  const pub = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-pc-pub-')),
    publicMode: true, adminToken: 'test-admin',
    controlPlatform: 'win32',
    controlExec: async () => { throw new Error('no debe ejecutar'); },
  });
  await new Promise((r) => pub.server.listen(0, '127.0.0.1', r));
  const pbase = `http://127.0.0.1:${pub.server.address().port}`;
  const auth = { Authorization: 'Bearer test-admin', 'Content-Type': 'application/json' };
  try {
    const cat = await fetch(pbase + '/api/actions/catalog', { headers: auth })
      .then((r) => r.json());
    assert.equal(cat.local, false);
    assert.ok(cat.actions.filter((a) => a.source === 'builtin')
      .every((a) => !a.disponible));
    const r = await fetch(pbase + '/api/actions/pc-lock',
      { method: 'POST', headers: auth, body: '{"confirm":true}' });
    assert.equal(r.status, 403);
  } finally { pub.server.close(); }
});

test('editor/panel: selector sin tipear ids, macro multi, confirmación en panel', () => {
  const read = (p) => readFileSync(new URL('../public/js/' + p, import.meta.url), 'utf8');
  const editor = read('editor.js');
  const widgets = read('widgets.js');
  assert.match(editor, /\/api\/actions\/catalog/);
  assert.match(editor, /Control de PC \(solo agente local\)/);
  assert.match(editor, /data-action-multi/);
  assert.doesNotMatch(editor, /Ids de acciones separados por coma/);
  assert.match(widgets, /requiresConfirmacion/);
  assert.match(widgets, /¿Seguro que querés/);
  assert.match(widgets, /confirm: confirmSend/);
});
