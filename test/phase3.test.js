import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WIDGETS, WIDGET_CATEGORIES, SPANS } from '../src/widgets.js';
import { RENDERERS } from '../public/js/widgets.js';
import { TEMPLATES, TEMPLATE_META, validateConfig } from '../src/config.js';
import { createAgent, isPrivateHost } from '../src/agent.js';
import { parseNvidiaSmi, parsePmsetBattery, parseWindowsBattery } from '../src/stats.js';

test('catálogo v0.6: 60+ widgets, cada uno completo', () => {
  assert.ok(WIDGETS.length >= 60, `solo ${WIDGETS.length} widgets`);
  const ids = new Set();
  for (const w of WIDGETS) {
    assert.ok(!ids.has(w.id), `id duplicado ${w.id}`);
    ids.add(w.id);
    assert.ok(w.name && w.description && w.icon, `${w.id} incompleto`);
    assert.ok(WIDGET_CATEGORIES.includes(w.category), `${w.id} categoría inválida: ${w.category}`);
    assert.ok(SPANS.includes(w.defaultSpan), `${w.id} span inválido`);
    assert.equal(typeof RENDERERS[w.id]?.mount, 'function', `falta render de ${w.id}`);
    for (const p of w.props) {
      assert.ok(p.key && p.label && p.type, `${w.id} prop incompleta`);
      assert.ok(['text', 'url', 'action', 'actions', 'number', 'textarea', 'ai-provider', 'ha-entity', 'automation-rule', 'widgets'].includes(p.type),
        `${w.id}.${p.key} tipo desconocido ${p.type}`);
    }
  }
  for (const cat of WIDGET_CATEGORIES) {
    assert.ok(WIDGETS.some((w) => w.category === cat), `categoría vacía ${cat}`);
  }
});

test('plantillas v0.6: 16+ válidas contra el registro', () => {
  assert.ok(Object.keys(TEMPLATES).length >= 16);
  assert.equal(TEMPLATE_META.length, Object.keys(TEMPLATES).length);
  for (const meta of TEMPLATE_META) {
    assert.ok(TEMPLATES[meta.id], `meta sin plantilla ${meta.id}`);
    const page = TEMPLATES[meta.id]();
    assert.equal(page.name, meta.name);
    assert.ok(page.widgets.length >= 2, `${meta.id} demasiado vacía`);
    assert.deepEqual(validateConfig({ pages: [page] }), [], `${meta.id} inválida`);
  }
});

test('stats nuevos: parsers GPU y batería PC', () => {
  assert.deepEqual(parseNvidiaSmi('NVIDIA RTX 4060, 37, 2048, 8192, 55'),
    { name: 'NVIDIA RTX 4060', percent: 37, memUsedMB: 2048, memTotalMB: 8192, temperatureC: 55 });
  assert.equal(parseNvidiaSmi(''), null);
  assert.deepEqual(parsePmsetBattery('-InternalBattery-0 82%; discharging; 4:12 remaining'),
    { percent: 82, charging: false });
  assert.deepEqual(parseWindowsBattery('76 2'), { percent: 76, charging: true });
  assert.equal(parseWindowsBattery('basura'), null);
});

test('proxy anti-SSRF: hosts privados bloqueados', () => {
  for (const h of ['localhost', '192.168.1.1', '10.0.0.5', '172.16.0.9',
    '100.100.1.1', '169.254.1.1', 'equipo.local', '::1']) {
    assert.equal(isPrivateHost(h), true, h);
  }
  for (const h of ['example.com', '8.8.8.8', 'bots.knjpro.site']) {
    assert.equal(isPrivateHost(h), false, h);
  }
});

let server, base;
before(async () => {
  const agent = createAgent({ dataDir: mkdtempSync(join(tmpdir(), 'deck3-')) });
  server = agent.server;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('API v0.6: widgets con categorías, plantillas con meta, QR y proxy', async () => {
  const w = await (await fetch(`${base}/api/widgets`)).json();
  assert.ok(w.widgets.length >= 60);
  assert.ok(w.templates.length >= 16);
  assert.ok(w.templates.every((t) => t.id && t.name && t.description));
  const tpl = await (await fetch(`${base}/api/templates/clima-tiempo`)).json();
  assert.equal(tpl.ok, true);
  assert.equal(tpl.page.name, 'Clima y tiempo');
  const qr = await (await fetch(`${base}/api/qr?text=${encodeURIComponent('https://tuweb.knjpro.site')}`)).json();
  assert.equal(qr.ok, true);
  assert.match(qr.svg, /<svg/);
  const blocked = await (await fetch(`${base}/api/proxy?url=${encodeURIComponent('http://192.168.1.1/admin')}`)).json();
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /no permitida/);
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.version, '0.24.0');
});

test('editor: paleta con buscador y categorías colapsables', () => {
  const editor = readFileSync(new URL('../public/js/editor.js', import.meta.url), 'utf8');
  assert.match(editor, /palette-search/);
  assert.match(editor, /palette-cat/);
  assert.match(editor, /Ya existe una página/);
  const widgets = readFileSync(new URL('../public/js/widgets.js', import.meta.url), 'utf8');
  assert.match(widgets, /subscribeTick/);
  assert.ok((widgets.match(/setInterval/g) || []).length <= 1,
    'los widgets no deben crear intervalos propios');
});
