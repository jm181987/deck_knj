// v0.18.0: el contenido entra en pantalla sin scroll, todo visible.
// Cálculo de grilla/escala (grid.js) + aserciones CSS + plantillas
// densas a tamaños reales de teléfono/tablet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packGrid, fitLayout, panelGridBox, gridFor, applyGrid }
  from '../public/js/grid.js';
import { TEMPLATES } from '../src/config.js';
import { VERSION } from '../src/agent.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SIZES = [[360, 740], [390, 844], [412, 915], [844, 390], [768, 1024]];

test('v0.18.0: packGrid simula auto-flow con spans y huecos', () => {
  // 2 columnas: 2x1, 1x1, 1x1, 2x2 -> filas 1+1+2 = 4
  const a = packGrid([{ span: '2x1' }, { span: '1x1' }, { span: '1x1' },
    { span: '2x2' }], 2);
  assert.equal(a.rows, 4);
  // Hueco sparse: 1x1, 2x1 (deja hueco), 1x1 va después, no rellena.
  const b = packGrid([{ span: '1x1' }, { span: '2x1' }, { span: '1x1' }], 2);
  assert.equal(b.rows, 3);
  assert.deepEqual(b.placements.map((p) => [p.row, p.col]),
    [[0, 0], [1, 0], [2, 0]]);
  // Span más ancho que la grilla se recorta a las columnas.
  assert.equal(packGrid([{ span: '12x2' }], 4).rows, 2);
  assert.equal(packGrid([], 2).rows, 0);
  // Grilla fina 6 cols: tres 2x2 por banda.
  const fine = packGrid(Array.from({ length: 7 }, () => ({ span: '2x2' })), 6);
  assert.equal(fine.rows, 6);
});

test('v0.18.0: fitLayout reparte la caja y escala con clamp', () => {
  const box = panelGridBox({ width: 360, height: 740 });
  assert.deepEqual(box, { width: 344, height: 660 }); // topbar+puntos+padding
  const few = fitLayout({ widgets: [{ span: '2x1' }, { span: '1x1' }],
    cols: 2, ...box });
  assert.equal(few.rows, 2);
  assert.ok(few.fits && few.scale > 0.9 && few.fontPx >= 13);
  const dense = fitLayout({
    widgets: Array.from({ length: 24 }, () => ({ span: '1x1' })),
    cols: 2, ...box });
  assert.equal(dense.rows, 12);
  assert.ok(dense.fits);
  assert.ok(dense.totalH <= box.height + 0.01);
  assert.ok(dense.scale >= 0.5 && dense.scale < 0.7, `escala ${dense.scale}`);
  assert.ok(dense.fontPx >= 7 && dense.gap < 8 && dense.padY < 10);
  // Extremo: 40 widgets igual entran (celdas chicas, escala piso).
  const extreme = fitLayout({
    widgets: Array.from({ length: 40 }, () => ({ span: '1x1' })),
    cols: 2, ...box });
  assert.ok(extreme.fits && extreme.scale === 0.5 && extreme.fontPx === 7);
  // Grilla fina declarada manda si sobra; si los widgets piden más
  // filas que las declaradas, mandan las necesarias (sin implícitas fuera).
  const declared = fitLayout({ widgets: [{ span: '2x1' }], cols: 4, rows: 6,
    width: 374, height: 764 });
  assert.equal(declared.rows, 6);
  const overflow = fitLayout({
    widgets: Array.from({ length: 20 }, () => ({ span: '2x2' })),
    cols: 6, rows: 8, width: 374, height: 764 });
  assert.ok(overflow.rows > 8 && overflow.fits);
  // Safe areas descuentan de la caja.
  const safe = panelGridBox({ width: 390, height: 844 },
    { top: 47, bottom: 34, left: 0, right: 0 });
  assert.equal(safe.height, 844 - 81 - 44 - 20 - 16);
});

test('v0.18.0: las 40 plantillas entran sin scroll a tamaños reales', () => {
  for (const [w, h] of SIZES) {
    const orientation = w > h ? 'landscape' : 'portrait';
    const box = panelGridBox({ width: w, height: h });
    for (const [id, make] of Object.entries(TEMPLATES)) {
      const page = make();
      const { cols, rows } = gridFor(page, orientation);
      const fit = fitLayout({ widgets: page.widgets, cols, rows, ...box });
      assert.ok(fit.fits, `${id} en ${w}x${h}: total ${fit.totalW}x${fit.totalH} > caja ${box.width}x${box.height}`);
      assert.ok(fit.totalH <= box.height + 0.01, `${id} alto ${w}x${h}`);
      assert.ok(fit.totalW <= box.width + 0.01, `${id} ancho ${w}x${h}`);
      assert.ok(fit.scale >= 0.5 && fit.scale <= 1.15, `${id} escala`);
      assert.ok(fit.fontPx >= 7, `${id} fuente ${fit.fontPx}`);
      assert.ok(fit.cellH > 0 && fit.cellW > 0, `${id} celda`);
    }
  }
});

test('v0.18.0: applyGrid escribe filas/escala y la vista previa lo usa', () => {
  const style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
  const gridEl = { style, dataset: {}, clientWidth: 344, clientHeight: 660 };
  const page = { widgets: Array.from({ length: 16 }, () => ({ span: '1x1' })) };
  const cols = applyGrid(gridEl, page, 'portrait');
  assert.equal(cols, 2);
  assert.equal(style.gridTemplateColumns, 'repeat(2, minmax(0, 1fr))');
  assert.equal(style.gridTemplateRows, 'repeat(8, minmax(0, 1fr))');
  assert.equal(gridEl.dataset.rows, '8');
  assert.ok(Number(style.props['--fit-scale']) < 1);
  assert.match(style.props['--fit-font'], /^\d+(\.\d+)?px$/);
  const panel = read('public/js/panel.js');
  assert.match(panel, /fitAllGrids/);
  assert.match(panel, /ResizeObserver/);
  assert.match(panel, /visualViewport/);
  const editor = read('public/js/editor.js');
  // La previa reajusta contra la caja real de la pantalla simulada.
  assert.match(editor, /replaceChildren\(grid\);\s*\n\s*\/\/ v0\.18\.0/);
});

test('v0.18.0: CSS sin scroll vertical/horizontal en panel y previa', () => {
  const css = read('public/css/app.css');
  assert.equal(VERSION, '0.18.0');
  // Panel 100dvh con safe areas; página y grilla overflow hidden.
  assert.match(css, /#panel\{height:100dvh;max-height:100dvh/);
  assert.match(css, /env\(safe-area-inset-top/);
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.match(css, /\.page\{[^}]*overflow:hidden/);
  assert.match(css, /\.grid\{[^}]*overflow:hidden/);
  assert.match(css, /#preview\{[^}]*overflow:hidden/);
  // Nada de scroll interno en widgets/listas del panel.
  for (const sel of ['.check-list', '.ai-msgs', '.ai-list']) {
    const rules = [...css.matchAll(new RegExp(
      sel.replace('.', '\\.') + '\\{[^}]*\\}', 'g'))].map((m) => m[0]);
    assert.ok(rules.length && rules.every((r) => !/overflow(-y)?:auto/.test(r)),
      `${sel} sin overflow auto: ${rules.join(' ')}`);
  }
  assert.ok(!/\.grid\[data-fine="1"\] \.widget\{overflow:auto\}/.test(css));
  // Escala fluida con clamp en fuente/padding/botones/iconos.
  assert.match(css, /--fit-scale/);
  assert.match(css, /font-size:calc\(var\(--fit-font\) \* var\(--widget-font,1\)\)/);
  assert.match(css, /\.widget button\{min-height:clamp\(/);
  assert.match(css, /\.w-icon\{width:clamp\(/);
  assert.match(css, /text-overflow:ellipsis/);
  // Topbar/puntos compactos incluidos en el alto.
  assert.match(css, /#topbar\{height:clamp\(38px,7dvh,44px\)\}/);
  assert.match(css, /#dots\{height:clamp\(16px,3\.4dvh,20px\)\}/);
});
