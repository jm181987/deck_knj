// Fase 6 v0.9.0, frente frontend: i18n es/pt/en, layout por teléfono,
// apariencia en capas, Smart Stack en el editor y aviso de actualización.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  APPEARANCE_DEFAULTS, APPEARANCE_OPTIONS, LANGS, TRANSLATIONS,
  appearanceVars, applyAppearance, applyI18n, detectLang, getLang,
  locale, setLang, t,
} from '../public/js/i18n.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const unescape = (s) => s.replace(/\\n/g, '\n').replace(/\\'/g, "'")
  .replace(/\\"/g, '"').replace(/\\\\/g, '\\');

// Claves usadas de verdad: t('...') en JS, data-i18n* en HTML y las
// etiquetas de APPEARANCE_FIELDS (se traducen con t(label) dinámico).
function usedKeys() {
  const keys = new Set();
  for (const file of ['public/js/panel.js', 'public/js/editor.js', 'public/js/i18n.js']) {
    const src = read(file);
    for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) keys.add(unescape(m[1]));
    for (const m of src.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)) keys.add(unescape(m[1]));
  }
  for (const file of ['public/index.html', 'public/editor.html']) {
    const src = read(file);
    for (const m of src.matchAll(/data-i18n(?:-placeholder|-title|-aria)?="([^"]+)"/g)) {
      keys.add(m[1]);
    }
  }
  const editor = read('public/js/editor.js');
  const fieldsBlock = editor.slice(editor.indexOf('APPEARANCE_FIELDS'),
    editor.indexOf('function appearanceFieldsHtml'));
  const optionKeys = new Set([...Object.keys(APPEARANCE_OPTIONS),
    ...Object.values(APPEARANCE_OPTIONS).flat()]);
  for (const m of fieldsBlock.matchAll(/'([^']+)'/g)) {
    if (!optionKeys.has(m[1])) keys.add(m[1]);
  }
  return keys;
}

test('i18n: diccionario pt/en sin claves faltantes para panel/editor/html', () => {
  const keys = usedKeys();
  assert.ok(keys.size > 150, `claves extraídas: ${keys.size}`);
  for (const lang of ['pt', 'en']) {
    const missing = [...keys].filter((k) => !TRANSLATIONS[lang][k]);
    assert.deepEqual(missing, [], `faltan en ${lang}: ${missing.join(' | ')}`);
  }
  assert.deepEqual(Object.keys(TRANSLATIONS.pt).sort(),
    Object.keys(TRANSLATIONS.en).sort(), 'pt y en tienen las mismas claves');
});

test('i18n: detectLang, setLang, t con vars y locale', () => {
  assert.deepEqual(LANGS.slice(0, 3), ['es', 'pt', 'en']); assert.equal(LANGS.length, 25);
  assert.equal(detectLang('pt-BR'), 'pt');
  assert.equal(detectLang('en-US'), 'en');
  assert.equal(detectLang('es-UY'), 'es');
  assert.equal(detectLang('fr-FR'), 'fr');
  assert.equal(detectLang({ language: 'pt-PT' }), 'pt');
  setLang('pt');
  assert.equal(getLang(), 'pt');
  assert.equal(t('Guardar'), 'Salvar');
  assert.equal(t('{n} widgets', { n: 7 }), '7 widgets');
  assert.equal(t('Editando el layout de {name}: solo afecta a ese teléfono.',
    { name: 'Pixel' }), 'Editando o layout de Pixel: afeta só esse telefone.');
  assert.equal(locale(), 'pt-BR');
  setLang('en');
  assert.equal(t('Guardar'), 'Save');
  assert.equal(locale(), 'en-US');
  setLang('es');
  assert.equal(t('Guardar'), 'Guardar');
  assert.equal(t('clave sin traducción {x}', { x: 1 }), 'clave sin traducción 1');
});

test('i18n: applyI18n traduce texto, placeholder, title y aria y re-aplica', () => {
  const makeEl = (attrs, text = '') => ({
    dataset: {}, textContent: text, attrs: { ...attrs },
    getAttribute(name) { return this.attrs[name] ?? null; },
    setAttribute(name, value) { this.attrs[name] = value; },
    matches: () => false,
  });
  const els = [
    makeEl({ 'data-i18n': 'Guardar' }, 'Guardar'),
    makeEl({ 'data-i18n-placeholder': 'Nombre del teléfono', placeholder: 'Nombre del teléfono' }),
    makeEl({ 'data-i18n-title': 'Recargar', title: 'Recargar' }),
    makeEl({ 'data-i18n-aria': 'Páginas', 'aria-label': 'Páginas' }),
  ];
  const root = {
    querySelectorAll: (selector) => els.filter((el) =>
      Object.keys(el.attrs).some((a) => selector === `[${a}]`)),
  };
  setLang('en');
  applyI18n(root);
  assert.equal(els[0].textContent, 'Save');
  assert.equal(els[1].attrs.placeholder, 'Phone name');
  assert.equal(els[2].attrs.title, 'Reload');
  assert.equal(els[3].attrs['aria-label'], 'Pages');
  setLang('pt');
  applyI18n(root); // la clave original sobrevive en dataset
  assert.equal(els[0].textContent, 'Salvar');
  assert.equal(els[1].attrs.placeholder, 'Nome do telefone');
  setLang('es');
});

test('apariencia: opciones del contrato y variables CSS por capa', () => {
  assert.deepEqual(APPEARANCE_OPTIONS, {
    accent: ['blue', 'violet', 'green', 'amber', 'rose', 'cyan'],
    radius: ['sharp', 'soft', 'round'],
    density: ['compact', 'normal', 'roomy'],
    fontScale: ['small', 'normal', 'large'],
    surface: ['solid', 'glass', 'outline', 'gradient'],
  });
  const vars = appearanceVars({
    accent: 'rose', radius: 'round', density: 'compact',
    fontScale: 'large', surface: 'glass',
  });
  assert.equal(vars['--accent'], '#f43f5e');
  assert.equal(vars['--radius'], '26px');
  assert.equal(vars['--grid-gap'], '6px');
  assert.equal(vars['--widget-font'], '1.14');
  assert.match(vars['--widget-blur'], /blur/);
  // Parcial / heredar: sin claves no emite variables; inválidas se ignoran.
  assert.deepEqual(appearanceVars({}), {});
  assert.deepEqual(appearanceVars(null), {});
  assert.deepEqual(appearanceVars({ accent: 'neon', radius: '' }), {});
  assert.ok(appearanceVars(APPEARANCE_DEFAULTS)['--accent']);

  const set = {}, toggled = {};
  const el = {
    style: {
      setProperty: (k, v) => { set[k] = v; },
      removeProperty: (k) => { delete set[k]; },
    },
    classList: { toggle: (name, on) => { toggled[name] = on; } },
  };
  applyAppearance(el, { accent: 'green', surface: 'outline' });
  assert.equal(set['--accent'], '#34d399');
  assert.equal(set['--widget-bg'], 'transparent');
  assert.equal(toggled['surf-outline'], true);
  assert.equal(toggled['surf-glass'], false);
  applyAppearance(el, {}); // heredar limpia todo
  assert.deepEqual(set, {});
  assert.equal(toggled['surf-outline'], false);
});

test('frontend: layout por teléfono, apariencia, stack y update presentes', () => {
  const editorHtml = read('public/editor.html');
  const editor = read('public/js/editor.js');
  const panel = read('public/js/panel.js');
  const indexHtml = read('public/index.html');
  // Selector de layout en la columna izquierda + botón usar compartido.
  assert.match(editorHtml, /id="layout-select"/);
  assert.match(editorHtml, /id="layout-use-shared"/);
  assert.match(editorHtml, /id="layout-note"/);
  assert.ok(editorHtml.indexOf('data-editor-pane="phone"') < editorHtml.indexOf('layout-box')); // v0.23.0: layout en Teléfono y acceso
  assert.match(editor, /\/api\/config\?layout=/);
  assert.match(editor, /layout: currentLayout/);
  assert.match(editor, /\/api\/config\/layout\?layout=/);
  assert.match(editor, /method: 'DELETE'/);
  // Apariencia global + página en el editor, widget en settings.
  assert.match(editorHtml, /id="appearance-settings"/);
  assert.match(editor, /appearanceFieldsHtml\('global'/);
  assert.match(editor, /appearanceFieldsHtml\('page'/);
  assert.match(editor, /appearanceFieldsHtml\('widget'/);
  assert.match(panel, /applyAppearance\(document\.documentElement, cfg\.appearance\)/);
  assert.match(panel, /applyAppearance\(section, page\.appearance\)/);
  assert.match(panel, /applyAppearance\(entry\.el, w\.appearance\)/);
  // Smart Stack: intervalo + hijos sin anidar.
  assert.match(editor, /smart-stack/);
  assert.match(editor, /props\.items/);
  assert.match(editor, /def\.id !== 'smart-stack'/);
  // Panel: layout propio y SSE filtrado por layout.
  assert.match(panel, /myLayout = cfg\.layout/);
  assert.match(panel, /configEventApplies/);
  // Idioma visible en topbar del panel y header del editor.
  assert.match(indexHtml, /id="panel-lang"/);
  assert.match(editorHtml, /id="editor-lang"/);
  assert.match(panel, /widgetCache\.clear\(\)/);
  // Aviso de actualización en ambos, una vez por sesión.
  assert.match(indexHtml, /id="update-slot"/);
  assert.match(editorHtml, /id="update-slot"/);
  const i18n = read('public/js/i18n.js');
  assert.match(i18n, /\/api\/update/);
  assert.match(i18n, /deck-update-dismissed/);
  assert.match(i18n, /deck-lang/);
});

test('frontend: assets v0.26.0 y service worker con i18n en el shell', () => {
  const owned = ['public/index.html', 'public/editor.html', 'public/js/panel.js',
    'public/js/editor.js', 'public/js/i18n.js', 'public/css/app.css', 'public/sw.js'];
  for (const file of owned) {
    assert.ok(!read(file).includes('0.8.0'), `${file} sin assets 0.8.0`);
  }
  const sw = read('public/sw.js');
  assert.match(sw, /deck-knj-v260/);
  assert.match(sw, /\/js\/i18n\.js\?v=0\.26.0/);
  assert.match(sw, /\/js\/i18n-widgets\.js\?v=0\.26.0/);
  assert.match(read('public/index.html'), /panel\.js\?v=0\.26.0/);
  assert.match(read('public/editor.html'), /editor\.js\?v=0\.26.0/);
  const css = read('public/css/app.css');
  for (const needle of ['--grid-gap', '--fit-scale', '--widget-pad-y', '--widget-font',
    '--widget-bg', '.surf-glass', '.surf-outline', '.update-banner', '.lang-select']) {
    assert.ok(css.includes(needle), `CSS incluye ${needle}`);
  }
});
