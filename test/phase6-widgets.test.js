// Fase 6 (v0.9.0) frente widgets/Android: registro+render pareados,
// validación smart-stack/appearance, i18n-widgets pt/en completo
// (170 widgets, 40 plantillas, categorías, props, frases internas),
// sparklines, parsers puros y multi-PC/firma Android.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WIDGETS, WIDGET_IDS, WIDGET_CATEGORIES, isValidWidget } from '../src/widgets.js';
import { TEMPLATE_META } from '../src/config.js';
import {
  RENDERERS, sparklinePoints, sparklineSvg, historySeries, nextStackIndex,
  summarizeCiRuns, summarizePullRequests, parsePrayerTimings, nextPrayer,
  unreadCount,
} from '../public/js/widgets.js';
import {
  WIDGET_I18N, TEMPLATE_I18N, PROP_LABEL_I18N, WIDGET_CATEGORIES_I18N,
  WIDGET_PHRASES, localizeWidgetDef, localizeCategory, localizePropLabel,
  localizeTemplate,
} from '../public/js/i18n-widgets.js';

const NEW_WIDGETS = ['smart-stack', 'radio', 'now-playing', 'external-ping',
  'github-ci', 'github-reviews', 'prayer-times', 'notification-center',
  'process-control', 'key-combo', 'history-chart'];

test('registro y render pareados: 170 widgets, 11 nuevos de fase 6', () => {
  assert.equal(WIDGETS.length, 172);
  assert.equal(Object.keys(RENDERERS).length, WIDGETS.length + 1); // + addon-widget genérico
  for (const w of WIDGETS) {
    assert.equal(typeof RENDERERS[w.id]?.mount, 'function', `falta render de ${w.id}`);
    assert.ok(WIDGET_CATEGORIES.includes(w.category), `categoría desconocida ${w.category}`);
  }
  for (const id of Object.keys(RENDERERS)) assert.ok(WIDGET_IDS.has(id) || id === 'addon-widget', `render sin registro: ${id}`);
  for (const id of NEW_WIDGETS) assert.ok(WIDGET_IDS.has(id), `falta widget nuevo ${id}`);
});

test('props de los widgets nuevos según contrato', () => {
  const byId = Object.fromEntries(WIDGETS.map((w) => [w.id, w]));
  const keys = (id) => byId[id].props.map((p) => p.key);
  assert.deepEqual(keys('smart-stack'), ['intervalSec', 'items']);
  assert.deepEqual(keys('radio'), ['label', 'url']);
  assert.match(byId.radio.props[1].default, /^https:\/\//);
  assert.deepEqual(keys('external-ping'), ['label', 'host', 'port']);
  assert.deepEqual(keys('github-ci'), ['repo']);
  assert.deepEqual(keys('github-reviews'), ['repo']);
  assert.deepEqual(keys('prayer-times'), ['label', 'lat', 'lon', 'method']);
  assert.deepEqual(keys('history-chart'), ['metric']);
});

test('isValidWidget: smart-stack recursivo sin anidados + appearance objeto', () => {
  assert.equal(isValidWidget({ type: 'smart-stack', props: { intervalSec: '10', items: [
    { type: 'clock', span: '2x1' }, { type: 'weather', props: { label: 'Rivera' } },
  ] } }), true);
  assert.equal(isValidWidget({ type: 'smart-stack', props: { items: [] } }), true);
  assert.equal(isValidWidget({ type: 'smart-stack' }), true);
  // Pila dentro de pila: no.
  assert.equal(isValidWidget({ type: 'smart-stack', props: { items: [
    { type: 'smart-stack', props: { items: [{ type: 'clock' }] } },
  ] } }), false);
  assert.equal(isValidWidget({ type: 'smart-stack', props: { items: [{ type: 'inventado' }] } }), false);
  assert.equal(isValidWidget({ type: 'smart-stack', props: { items: 'clock' } }), false);
  assert.equal(isValidWidget({ type: 'smart-stack', props: { items: [{ type: 'clock', span: '13x9' }] } }), false);
  // appearance: objeto si viene.
  assert.equal(isValidWidget({ type: 'cpu', appearance: { accent: '#fff' } }), true);
  assert.equal(isValidWidget({ type: 'cpu', appearance: [] }), false);
  assert.equal(isValidWidget({ type: 'cpu', appearance: 'oscuro' }), false);
  assert.equal(isValidWidget({ type: 'smart-stack', appearance: {}, props: { items: [
    { type: 'clock', appearance: { fontScale: 2 } },
  ] } }), true);
  assert.equal(isValidWidget({ type: 'smart-stack', props: { items: [
    { type: 'clock', appearance: 3 },
  ] } }), false);
});

test('i18n-widgets: pt/en completos para widgets, plantillas, categorías y props', () => {
  assert.equal(TEMPLATE_META.length, 40);
  for (const lang of ['pt', 'en']) {
    for (const w of WIDGETS) {
      const entry = WIDGET_I18N[lang][w.id];
      assert.ok(entry?.name, `${lang} sin nombre para ${w.id}`);
      assert.ok(entry?.description, `${lang} sin descripción para ${w.id}`);
      assert.notEqual(entry.description, w.description, `${lang} descripción sin traducir ${w.id}`);
    }
    for (const meta of TEMPLATE_META) {
      const entry = TEMPLATE_I18N[lang][meta.id];
      assert.ok(entry?.name, `${lang} sin nombre de plantilla ${meta.id}`);
      assert.ok(entry?.description, `${lang} sin descripción de plantilla ${meta.id}`);
    }
    for (const cat of WIDGET_CATEGORIES) {
      assert.ok(WIDGET_CATEGORIES_I18N[lang][cat], `${lang} sin categoría ${cat}`);
    }
    const labels = [...new Set(WIDGETS.flatMap((w) => w.props.map((p) => p.label)))];
    for (const label of labels) {
      assert.ok(PROP_LABEL_I18N[lang][label], `${lang} sin etiqueta de prop «${label}»`);
    }
  }
});

test('localize*: traduce, normaliza lang y cae a español', () => {
  const def = WIDGETS.find((w) => w.id === 'prayer-times');
  const pt = localizeWidgetDef(def, 'pt-BR');
  assert.equal(pt.name, 'Horários de oração');
  assert.equal(pt.category, 'Tempo');
  assert.equal(pt.props.find((p) => p.key === 'method').label, 'Método de cálculo (Aladhan)');
  assert.equal(localizeWidgetDef(def, 'es').name, def.name);
  assert.equal(localizeWidgetDef(def, 'fr').name, def.name);
  assert.equal(localizeCategory('Web y datos', 'en'), 'Web and data');
  assert.equal(localizeCategory('Web y datos', 'es'), 'Web y datos');
  assert.equal(localizePropLabel({ key: 'port', label: 'Puerto' }, 'en'), 'Port');
  assert.equal(localizePropLabel('Puerto', 'pt'), 'Porta');
  const meta = TEMPLATE_META.find((t) => t.id === 'radio-musica');
  assert.equal(localizeTemplate(meta, 'en').name, 'Radio and music');
  assert.equal(localizeTemplate(meta, 'es').name, meta.name);
  // No muta el original.
  assert.equal(def.name, 'Horarios de oración');
});

test('frases internas de widgets.js: toda clave t()/título tiene pt y en', () => {
  const src = readFileSync(new URL('../public/js/widgets.js', import.meta.url), 'utf8');
  const keys = new Set();
  for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) keys.add(m[1]);
  for (const m of src.matchAll(/head\('[^']*', '([^']+)'\)/g)) keys.add(m[1]);
  for (const m of src.matchAll(/deviceWidget\('([^']+)'/g)) keys.add(m[1]);
  for (const m of src.matchAll(/asyncWidget\('[^']*', '([^']+)'/g)) keys.add(m[1]);
  for (const m of src.matchAll(/buttonWidget\('[^']*', '([^']+)', '([^']+)'/g)) {
    keys.add(m[1]); keys.add(m[2]);
  }
  for (const m of src.matchAll(/noData\(el, '[^']*', '[^']+', '([^']+)'\)/g)) keys.add(m[1]);
  const codes = src.match(/codes = \{([^}]+)\}/);
  for (const m of codes[1].matchAll(/: '([^']+)'/g)) keys.add(m[1]);
  for (const m of src.matchAll(/\['([^']+)', \(v\)/g)) keys.add(m[1]);
  for (const k of ['Enfoque', 'Descanso', 'Cara', 'Cruz']) keys.add(k);
  assert.ok(keys.size > 300, `solo ${keys.size} frases detectadas`);
  for (const key of keys) {
    assert.ok(WIDGET_PHRASES.pt[key], `pt sin frase «${key}»`);
    assert.ok(WIDGET_PHRASES.en[key], `en sin frase «${key}»`);
  }
  // Importa t/locale del contrato y fechas con locale(), no 'es' fijo.
  assert.match(src, /import \{ t as tBase, locale \} from '\.\/i18n\.js\?v=0\.20\.0'/);
  assert.ok(!/toLocale\w+\('es'/.test(src), 'queda una fecha con locale fijo es');
});

test('sparkline: puntos, vacío, plano y SVG de dos series', () => {
  assert.equal(sparklinePoints([]), '');
  assert.equal(sparklinePoints([5]), '2,14 98,14');
  const pts = sparklinePoints([0, 50, 100], 100, 28).split(' ');
  assert.equal(pts.length, 3);
  assert.equal(pts[0], '2,26');
  assert.equal(pts[2], '98,2');
  // Serie plana: sin división por cero, línea al medio.
  assert.ok(sparklinePoints([7, 7, 7]).split(' ').every((p) => p.endsWith(',14')));
  assert.equal(sparklineSvg([]), '');
  assert.equal(sparklineSvg([1]), '');
  const svg = sparklineSvg([[1, 2, 3], [3, 2, 1]], { label: 'red' });
  assert.equal((svg.match(/<polyline/g) || []).length, 2);
  assert.match(svg, /aria-label="red"/);
});

test('historySeries: ventana de una hora, at ISO o ms, nulos fuera', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  const samples = [
    { at: '2026-12-26T10:30:00Z', cpu: 10, ram: 40, rx: 1, tx: 2, battery: 90 },
    { at: now - 30 * 60000, cpu: 20, ram: null, rx: 3, tx: 4, battery: null },
    { at: new Date(now - 60000).toISOString(), cpu: 30, ram: 50, rx: 5, tx: 6, battery: 88 },
  ];
  assert.deepEqual(historySeries(samples, 'cpu', now).map((x) => x.value), [20, 30]);
  assert.deepEqual(historySeries(samples, 'ram', now).map((x) => x.value), [50]);
  assert.deepEqual(historySeries(samples, 'battery', now).map((x) => x.value), [88]);
  assert.deepEqual(historySeries(samples, 'network', now), []);
  assert.deepEqual(historySeries(null, 'cpu', now), []);
});

test('parsers puros: CI, PRs, oración, pila y no leídas', () => {
  const runs = summarizeCiRuns({ workflow_runs: [
    { name: 'Android APK', status: 'completed', conclusion: 'success', head_branch: 'main', created_at: '2026-12-26T10:00:00Z' },
    { name: 'Tests', status: 'in_progress', conclusion: null, head_branch: 'dev' },
    { display_title: 'Deploy', status: 'completed', conclusion: 'failure' },
  ] });
  assert.deepEqual(runs.map((r) => [r.ok, r.running]), [[true, false], [false, true], [false, false]]);
  assert.deepEqual(summarizeCiRuns({}), []);

  const prs = summarizePullRequests([
    { number: 12, title: 'Fase 6', user: { login: 'jm181987' }, draft: false,
      requested_reviewers: [{ login: 'ana' }, { login: 'luis' }] },
    { number: 13, title: 'WIP', user: { login: 'x' }, draft: true, requested_reviewers: [] },
  ]);
  assert.deepEqual(prs[0].reviewers, ['ana', 'luis']);
  assert.equal(prs[1].draft, true);
  assert.deepEqual(summarizePullRequests(null), []);

  const rows = parsePrayerTimings({ data: { timings: {
    Fajr: '04:30 (UYST)', Sunrise: '06:00', Dhuhr: '12:30', Asr: '16:45',
    Maghrib: '20:15', Isha: '21:45', Imsak: '04:20',
  } } });
  assert.deepEqual(rows.map((r) => r.name),
    ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']);
  assert.equal(rows[0].time, '04:30');
  const noon = new Date(2026, 11, 26, 12, 0);
  assert.deepEqual(nextPrayer(rows, noon),
    { name: 'Dhuhr', time: '12:30', inMinutes: 30, tomorrow: false });
  const night = new Date(2026, 11, 26, 23, 0);
  const next = nextPrayer(rows, night);
  assert.equal(next.name, 'Fajr');
  assert.equal(next.tomorrow, true);
  assert.equal(next.inMinutes, 330);
  assert.equal(nextPrayer([], noon), null);

  assert.equal(nextStackIndex(0, 3, 1), 1);
  assert.equal(nextStackIndex(2, 3, 1), 0);
  assert.equal(nextStackIndex(0, 3, -1), 2);
  assert.equal(nextStackIndex(0, 0, 1), 0);

  assert.equal(unreadCount([{ read: true }, { read: false }, {}]), 2);
  assert.equal(unreadCount([]), 0);
});

test('Android multi-PC: lista, activo, migración y versión 0.20.0', () => {
  const java = readFileSync(new URL(
    '../android/app/src/main/java/site/knjpro/deck/MainActivity.java', import.meta.url), 'utf8');
  assert.match(java, /KEY_AGENTS = "agents"/);
  assert.match(java, /KEY_ACTIVE = "activeAgentUrl"/);
  assert.match(java, /migrateAgents\(\)/);
  assert.match(java, /prefs\.getString\(KEY_URL, null\)/); // migración desde agentUrl
  assert.match(java, /removeAgent\(/);
  assert.match(java, /renderAgents\(\)/);
  const gradle = readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8');
  assert.match(gradle, /versionCode 18/);
  assert.match(gradle, /versionName "0\.20\.0"/);
  assert.match(gradle, /DECK_KEYSTORE_PATH/);
  assert.match(gradle, /signingConfigs/);
});

test('workflow Android: firma release solo con secretos, debug si no', () => {
  const yml = readFileSync(new URL('../.github/workflows/android.yml', import.meta.url), 'utf8');
  for (const secret of ['ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD',
    'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD']) {
    assert.ok(yml.includes(`secrets.${secret}`), `falta secreto ${secret}`);
  }
  assert.match(yml, /assembleRelease/);
  assert.match(yml, /deck-knj-release-apk/);
  assert.match(yml, /assembleDebug/);
  assert.match(yml, /deck-knj-debug-apk/);
  const readme = readFileSync(new URL('../android/README.md', import.meta.url), 'utf8');
  assert.match(readme, /keytool -genkeypair/);
  assert.match(readme, /ANDROID_KEYSTORE_BASE64/);
  assert.match(readme, /multi-PC|Varias PCs/);
});
