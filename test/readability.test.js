// v0.23.0: legibilidad real. El sin-scroll achicaba a fuente 7px y
// cortaba valores con ellipsis; ahora pisos legibles + paginación
// interna de páginas sobrecargadas + aviso/división en el editor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { READABLE, readableRows, paginateWidgets, pageReadability,
  splitPage, fitLayout, panelGridBox, gridFor, parseSpan, applyGrid }
  from '../public/js/grid.js';
import { WIDGETS } from '../src/widgets.js';
import { TEMPLATES } from '../src/config.js';
import { VERSION } from '../src/agent.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SIZES = [[360, 740], [390, 844], [844, 390]];

test('v0.23.0: pisos legibles y filas por pantalla', () => {
  assert.equal(VERSION, '0.28.0');
  assert.ok(READABLE.minFontPx >= 13 && READABLE.minSubPx >= 11);
  assert.ok(READABLE.minBigPx >= 18 && READABLE.minButtonPx >= 40);
  // 360x740: caja 660px -> 6 filas legibles (v0.28.0 piso 92px);
  // landscape 310 -> 3.
  assert.equal(readableRows(panelGridBox({ width: 360, height: 740 }).height), 6);
  assert.equal(readableRows(panelGridBox({ width: 844, height: 390 }).height), 3);
  // Ni la página más densa baja la fuente del piso.
  const box = panelGridBox({ width: 360, height: 740 });
  const extreme = fitLayout({
    widgets: Array.from({ length: 40 }, () => ({ span: '1x1' })),
    cols: 2, ...box });
  assert.ok(extreme.fontPx >= 13, `fuente ${extreme.fontPx}`);
  assert.ok(extreme.subPx >= 11 && extreme.bigPx >= 18);
  assert.equal(extreme.readable, false); // debe paginarse, no achicarse
});

test('v0.23.0: paginación interna preserva orden y filas legibles', () => {
  const widgets = Array.from({ length: 24 }, (_, i) => ({ id: i, span: '1x1' }));
  const parts = paginateWidgets(widgets, 2, 7);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts.flat().map((w) => w.id), widgets.map((w) => w.id));
  for (const part of parts) {
    const fit = fitLayout({ widgets: part, cols: 2,
      ...panelGridBox({ width: 360, height: 740 }) });
    assert.ok(fit.rows <= 7 && fit.readable && fit.fontPx >= 13);
  }
  // Página razonable: una sola pantalla, todo visible sin scroll.
  const ok = paginateWidgets(widgets.slice(0, 8), 2, 7);
  assert.equal(ok.length, 1);
  // Widget más alto que el límite va solo, no se parte.
  const tall = paginateWidgets(
    [{ span: '2x8' }, { span: '1x1' }], 2, 7);
  assert.equal(tall.length, 2);
});

test('v0.23.0: los 183 widgets entran legibles en su tamaño mínimo', () => {
  assert.equal(WIDGETS.length, 183);
  for (const w of WIDGETS) assert.ok(w.minSpan, `${w.id} sin minSpan`);
  for (const [vw, vh] of SIZES) {
    const orientation = vw > vh ? 'landscape' : 'portrait';
    const cols = orientation === 'landscape' ? 4 : 2;
    const box = panelGridBox({ width: vw, height: vh });
    for (const def of WIDGETS) {
      const fit = fitLayout({ widgets: [{ span: def.minSpan }], cols, ...box });
      const sp = parseSpan(def.minSpan);
      const sc = Math.min(sp.cols, cols);
      const wPx = fit.cellW * sc + fit.gap * (sc - 1);
      const hPx = fit.cellH * sp.rows + fit.gap * (sp.rows - 1);
      assert.ok(wPx >= 130 && hPx >= 80,
        `${def.id} ${def.minSpan} en ${vw}x${vh}: ${Math.round(wPx)}x${Math.round(hPx)}`);
      assert.ok(fit.fontPx >= 13 && fit.subPx >= 11 && fit.bigPx >= 18,
        `${def.id} fuentes en ${vw}x${vh}`);
    }
  }
});

test('v0.23.0: plantillas densas paginadas, cero partes ilegibles', () => {
  for (const [vw, vh] of SIZES) {
    const orientation = vw > vh ? 'landscape' : 'portrait';
    const box = panelGridBox({ width: vw, height: vh });
    for (const [id, make] of Object.entries(TEMPLATES)) {
      const page = make();
      const { cols } = gridFor(page, orientation);
      const parts = paginateWidgets(page.widgets, cols, readableRows(box.height));
      assert.deepEqual(parts.flat().map((w) => w.id),
        page.widgets.map((w) => w.id), `${id} orden`);
      for (const part of parts) {
        const fit = fitLayout({ widgets: part, cols, ...box });
        assert.ok(fit.fits && fit.readable,
          `${id} en ${vw}x${vh}: celda ${Math.round(fit.cellW)}x${Math.round(fit.cellH)}`);
        assert.ok(fit.fontPx >= 13 && fit.subPx >= 11 && fit.bigPx >= 18,
          `${id} fuentes ${fit.fontPx}/${fit.subPx}/${fit.bigPx}`);
      }
    }
  }
});

test('v0.23.0: splitPage divide solo si sobrecargada', () => {
  const dense = { name: 'Trabajo',
    widgets: Array.from({ length: 24 }, (_, i) => ({ id: `w${i}`, span: '1x1' })) };
  const info = pageReadability(dense, 'portrait');
  assert.equal(info.overloaded, true);
  const divided = splitPage(dense);
  assert.equal(divided.length, 2);
  assert.deepEqual(divided.map((p) => p.name), ['Trabajo', 'Trabajo 2']);
  assert.equal(divided.flatMap((p) => p.widgets).length, 24);
  const light = { name: 'Casa', widgets: [{ span: '2x1' }, { span: '1x1' }] };
  assert.equal(pageReadability(light, 'portrait').overloaded, false);
  assert.equal(splitPage(light), null);
});

test('v0.23.0: CSS sin ellipsis en valor principal y botones >=40px', () => {
  const css = read('public/css/app.css');
  const big = [...css.matchAll(/\.widget \.big\{[^}]*\}/g)].map((m) => m[0]);
  assert.ok(big.length >= 2);
  assert.ok(big.every((r) => !/text-overflow:ellipsis/.test(r)),
    `big sin ellipsis: ${big.join(' ')}`);
  assert.match(css, /\.widget \.big\{font-size:clamp\(18px/);
  assert.match(css, /\.widget \.sub\{font-size:max\(11px/);
  assert.match(css, /\.widget h3\{font-size:max\(11px/);
  assert.match(css, /\.widget button\{min-height:40px/);
  assert.match(css, /\.calc-grid button\{min-height:40px/);
  assert.match(css, /word-break:normal/); // números no se parten
  // Compacto: secundarios/listas resumidos a ítems completos.
  assert.match(css, /\[data-size="compact"\] \.sub/);
  assert.match(css, /\[data-size="compact"\] table tr:nth-child\(n\+4\)/);
  assert.match(css, /\.page-warning/);
  assert.match(css, /\.span-warning/);
});

test('v0.23.0: panel pagina y editor avisa/divide', () => {
  const panel = read('public/js/panel.js');
  assert.match(panel, /paginateWidgets\(page\.widgets/);
  assert.match(panel, /displayPages/);
  const editor = read('public/js/editor.js');
  assert.match(editor, /drawPageWarning/);
  assert.match(editor, /splitPage\(page\(\)\)/);
  assert.match(editor, /spanWarningHtml/);
  assert.match(editor, /apply-min-span/);
  const html = read('public/editor.html');
  assert.match(html, /id="page-warning"/);
  // applyGrid anota tamaño real por widget.
  const child = { dataset: { span: '1x1' }, classList: [] };
  const style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
  const gridEl = { style, dataset: {}, clientWidth: 344, clientHeight: 660,
    children: [child] };
  applyGrid(gridEl, { widgets: [{ span: '1x1' }] }, 'portrait');
  assert.ok(['compact', 'regular', 'roomy'].includes(child.dataset.size));
});
