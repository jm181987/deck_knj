import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAction, runAction, runMedia, MEDIA_COMMANDS } from '../src/actions.js';
import { collectStats } from '../src/stats.js';
import { WIDGETS, WIDGET_IDS, isValidWidget } from '../src/widgets.js';
import { RENDERERS } from '../public/js/widgets.js';

test('allowlist: acción desconocida no ejecuta nada', () => {
  const cfg = { actions: [{ id: 'ok', label: 'OK', type: 'url', url: 'https://example.com' }] };
  assert.equal(findAction(cfg, 'ok').label, 'OK');
  assert.equal(findAction(cfg, 'rm'), null);
  const r = runAction(null);
  assert.equal(r.ok, false);
  assert.match(r.error, /allowlist/);
});

test('allowlist: type desconocido y URL no-http se rechazan', () => {
  assert.equal(runAction({ id: 'x', label: 'X', type: 'shell', command: 'id' }).ok, false);
  assert.equal(runAction({ id: 'x', label: 'X', type: 'url', url: 'file:///etc/passwd' }).ok, false);
});

test('media: solo comandos de la tabla fija', async () => {
  assert.deepEqual(MEDIA_COMMANDS, ['play-pause', 'next', 'prev', 'vol-up', 'vol-down', 'mute']);
  const r = await runMedia('rm -rf /');
  assert.equal(r.ok, false);
});

test('stats: forma completa con datos reales', async () => {
  const s = await collectStats();
  assert.ok(s.cpu.cores >= 1);
  assert.ok(s.ram.total > 0 && s.ram.usedPercent >= 0 && s.ram.usedPercent <= 100);
  assert.ok(s.system.hostname);
  assert.ok(s.system.uptimeSec >= 0);
  assert.ok(Array.isArray(s.network.addresses));
  assert.ok(Array.isArray(s.processes));
});

test('registro: cada widget del servidor tiene render en el panel', () => {
  assert.ok(WIDGETS.length >= 15);
  for (const w of WIDGETS) {
    assert.equal(typeof RENDERERS[w.id]?.mount, 'function', `falta render de ${w.id}`);
  }
  for (const id of Object.keys(RENDERERS)) assert.ok(WIDGET_IDS.has(id) || id === 'addon-widget', `render sin registro: ${id}`);
});

test('isValidWidget valida tipo y span', () => {
  assert.equal(isValidWidget({ type: 'cpu', span: '2x1', props: {} }), true);
  assert.equal(isValidWidget({ type: 'cpu', span: '9x9' }), false);
  assert.equal(isValidWidget({ type: 'inventado' }), false);
});
