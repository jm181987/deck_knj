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
  assert.equal(store.config.pages[0].name, 'Sistema');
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
