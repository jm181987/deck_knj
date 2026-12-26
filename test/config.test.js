import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigStore, defaultConfig, validateConfig, TEMPLATES } from '../src/config.js';

test('config por defecto es válida y trae 3 páginas', () => {
  const cfg = defaultConfig();
  assert.deepEqual(validateConfig(cfg), []);
  assert.equal(cfg.pages.length, 3);
});

test('las 4 plantillas generan páginas válidas', () => {
  for (const make of Object.values(TEMPLATES)) {
    const cfg = { ...defaultConfig(), pages: [make()] };
    assert.deepEqual(validateConfig(cfg), []);
  }
});

test('validateConfig rechaza widget desconocido y acción sin allowlist válida', () => {
  const bad = { pages: [{ name: 'X', widgets: [{ id: 'a', type: 'no-existe', span: '1x1', props: {} }] }],
    actions: [{ id: 'x', label: 'X', type: 'shell', command: 'rm -rf /' }] };
  const errors = validateConfig(bad);
  assert.ok(errors.some((e) => e.includes('widget inválido')));
  assert.ok(errors.some((e) => e.includes('type debe ser')));
});

test('updatePages guarda páginas pero no deja tocar acciones', () => {
  const dir = mkdtempSync(join(tmpdir(), 'deck-'));
  const store = new ConfigStore(dir);
  const before = store.config.actions;
  const r = store.updatePages([TEMPLATES.sistema()]);
  assert.equal(r.ok, true);
  assert.equal(store.config.pages[0].name, 'Este dispositivo');
  assert.deepEqual(store.config.actions, before);
  const bad = store.updatePages([]);
  assert.equal(bad.ok, false);
});

test('publicView no expone comandos ni secretos', () => {
  const dir = mkdtempSync(join(tmpdir(), 'deck-'));
  const store = new ConfigStore(dir);
  store.config.webhookSecrets = { x: 'secreto' };
  const view = JSON.stringify(store.publicView());
  assert.ok(!view.includes('secreto'));
  assert.ok(!view.includes('command'));
});

test('plantillas por defecto: datos de este dispositivo, servidor opcional', () => {
  const types = (pg) => pg.widgets.map((w) => w.type);
  assert.ok(types(TEMPLATES.inicio()).includes('battery'));
  assert.ok(!types(TEMPLATES.inicio()).includes('cpu'));
  assert.deepEqual(types(TEMPLATES.sistema()),
    ['battery', 'connection', 'storage', 'device-memory', 'screen', 'device-system', 'ping', 'orientation']);
  assert.ok(types(TEMPLATES.servidor()).includes('cpu'));
  assert.ok(!defaultConfig().pages.some((pg) => pg.name === 'Servidor'));
});

test('migración modo público: widgets del servidor pasan a este dispositivo una vez', () => {
  const dir = mkdtempSync(join(tmpdir(), 'deck-'));
  const local = new ConfigStore(dir);
  local.updatePages([{ name: 'Sistema', widgets: [
    { id: 'a', type: 'cpu', span: '2x1', props: {} },
    { id: 'b', type: 'ram', span: '1x1', props: {} },
    { id: 'c', type: 'processes', span: '2x2', props: {} },
  ] }]);
  const pub = new ConfigStore(dir, { publicMode: true });
  assert.equal(pub.config.pages[0].name, 'Este dispositivo');
  assert.deepEqual(pub.config.pages[0].widgets.map((w) => w.type),
    ['device-memory', 'battery', 'screen']);
  // Segunda vez no toca: si el dueño agrega un widget Servidor, queda.
  pub.updatePages([{ name: 'Servidor', widgets: [{ id: 'd', type: 'cpu', span: '1x1', props: {} }] }]);
  const again = new ConfigStore(dir, { publicMode: true });
  assert.equal(again.config.pages[0].widgets[0].type, 'cpu');
});
