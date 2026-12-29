// v0.28.0: legibilidad total. Jorge: «la pantalla de rendimiento y
// bueno todas deben ajustar contenido para que todo sea legible».
// Causas que cortaban: filas declaradas (8) que no se recortaban al
// paginar -> tarjetas bajas con medio panel vacío; celda de 84px que
// no alcanzaba para título+valor+secundario; listas con conteo fijo
// que dejaban medio ítem; calculadora 2x1 con 5 filas de botones;
// textos bajo el piso (.big small, fuente «pequeña», ítems de 32px).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { READABLE, panelGridBox, readableGrid, readableRows,
  readableWidgets, paginateWidgets, fitLayout, parseSpan, applyGrid }
  from '../public/js/grid.js';
import { TEMPLATES } from '../src/config.js';
import { WIDGETS } from '../src/widgets.js';
import { VERSION } from '../src/agent.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SIZES = [[320, 568], [360, 740], [390, 844], [844, 390]];

function partsOf(page, vw, vh) {
  const orient = vw > vh ? 'landscape' : 'portrait';
  const box = panelGridBox({ width: vw, height: vh });
  const g = readableGrid(page, orient, box);
  const parts = paginateWidgets(page.widgets, g.cols, g.maxRows);
  return { orient, box, g, parts };
}

test('v0.28.0 rendimiento: tarjetas completas en vertical y horizontal', () => {
  assert.equal(VERSION, '0.28.0');
  const expected = { '320x568': [2, 2], '360x740': [3, 1],
    '390x844': [4], '844x390': [2, 2] };
  for (const [vw, vh] of SIZES) {
    const page = TEMPLATES.rendimiento();
    const { box, g, parts } = partsOf(page, vw, vh);
    assert.deepEqual(parts.map((p) => p.length), expected[`${vw}x${vh}`],
      `rendimiento ${vw}x${vh} partes`);
    for (const part of parts) {
      const fit = fitLayout({ widgets: part, cols: g.cols, rows: g.rows,
        maxRows: g.maxRows, ...box });
      const cardW = fit.cellW * 4 + fit.gap * 3;
      const cardH = fit.cellH * 2 + fit.gap;
      assert.ok(fit.fits && fit.readable, `rendimiento ${vw}x${vh} legible`);
      assert.ok(cardH >= 183, `tarjeta ${vw}x${vh}: ${Math.round(cardW)}x${Math.round(cardH)}`);
      assert.ok(cardW >= 300, `ancho tarjeta ${vw}x${vh}`);
    }
  }
  // La causa raíz: filas declaradas 8 en caja chica no reparten el
  // alto entre filas vacías.
  const box = panelGridBox({ width: 320, height: 568 });
  const fit = fitLayout({ widgets: TEMPLATES.rendimiento().widgets.slice(0, 2),
    cols: 4, rows: 8, ...box });
  assert.equal(fit.rows, 4);
  assert.ok(fit.cellH * 2 + fit.gap >= 183);
});

test('v0.28.0 todas las plantillas: cero partes ilegibles en 4 tamaños', () => {
  assert.ok(READABLE.minCellH >= 92 && READABLE.minWidgetW >= 120);
  for (const [vw, vh] of SIZES) {
    for (const [id, make] of Object.entries(TEMPLATES)) {
      const page = make();
      const { box, g, parts } = partsOf(page, vw, vh);
      assert.deepEqual(parts.flat().map((w) => w.id),
        page.widgets.map((w) => w.id), `${id} orden ${vw}x${vh}`);
      for (const part of parts) {
        const fit = fitLayout({ widgets: part, cols: g.cols, rows: g.rows,
          maxRows: g.maxRows, ...box });
        assert.ok(fit.fits && fit.readable,
          `${id} ${vw}x${vh}: celda ${Math.round(fit.cellW)}x${Math.round(fit.cellH)}`);
        assert.ok(fit.fontPx >= 13 && fit.subPx >= 11 && fit.bigPx >= 18,
          `${id} fuentes ${vw}x${vh}`);
        for (const w of part) {
          const sp = parseSpan(w.span);
          const sc = Math.min(sp.cols, g.cols);
          const wPx = fit.cellW * sc + fit.gap * (sc - 1);
          const hPx = fit.cellH * sp.rows + fit.gap * (sp.rows - 1);
          assert.ok(wPx >= READABLE.minWidgetW && hPx >= READABLE.minWidgetH,
            `${id}/${w.type} ${vw}x${vh}: ${Math.round(wPx)}x${Math.round(hPx)}`);
        }
      }
    }
  }
});

test('v0.28.0 grilla fina angosta: columnas bajan, widget no se achica', () => {
  const box = panelGridBox({ width: 360, height: 740 });
  const page = { name: 'Fina', grid: { portrait: { cols: 6, rows: 8 } },
    widgets: Array.from({ length: 6 }, (_, i) => ({ id: i, span: '1x1' })) };
  const g = readableGrid(page, 'portrait', box);
  assert.equal(g.declaredCols, 6);
  assert.equal(g.cols, 2); // 1x1 de 168px, no de 51px
  const parts = paginateWidgets(page.widgets, g.cols, g.maxRows);
  for (const part of parts) {
    const fit = fitLayout({ widgets: part, cols: g.cols, rows: g.rows,
      maxRows: g.maxRows, ...box });
    assert.ok(fit.readable && fit.cellW >= READABLE.minWidgetW);
  }
});

test('v0.28.0 widget más chico que su contenido crece en pantalla', () => {
  const bumped = readableWidgets([
    { type: 'calculator', span: '2x1' }, { type: 'checklist', span: '2x1' },
    { type: 'volume', span: '1x1' }, { type: 'clock', span: '2x1' },
    { type: 'perf-memory', span: '4x2' }]);
  assert.deepEqual(bumped.map((w) => w.span),
    ['2x2', '2x2', '2x1', '2x1', '4x2']);
  // Plantillas: ningún widget bajo su tamaño mínimo de contenido.
  const defs = new Map(WIDGETS.map((w) => [w.id, w]));
  for (const [id, make] of Object.entries(TEMPLATES)) {
    for (const w of make().widgets) {
      const def = defs.get(w.type);
      if (!def) continue;
      const sp = parseSpan(w.span); const mn = parseSpan(def.minSpan);
      assert.ok(sp.cols >= mn.cols && sp.rows >= mn.rows,
        `${id}/${w.type} ${w.span} < mínimo ${def.minSpan}`);
    }
  }
});

test('v0.28.0 CSS: pisos duros, listas enteras y Rendimiento adaptable', () => {
  const css = read('public/css/app.css');
  // Pisos: base 13, secundario/título 12, valor 18, tocables 40.
  assert.match(css, /\.widget\{font-size:max\(13px/);
  assert.match(css, /\.widget h3\{font-size:max\(12px/);
  assert.match(css, /\.widget \.sub\{font-size:max\(12px/);
  assert.match(css, /\.widget \.big\.mid\{font-size:clamp\(18px/);
  assert.match(css, /\.widget \.big small\{font-size:max\(11px/);
  assert.match(css, /\.check-item\{min-height:40px/);
  assert.match(css, /\.habit-dot\{width:40px;height:40px;min-height:40px/);
  assert.match(css, /\.calc-grid button\{min-height:40px/);
  // Listas por banda de alto real: menos ítems enteros, nunca medio.
  for (const band of ['xs', 's', 'm', 'l']) {
    assert.match(css, new RegExp(`\\[data-h="${band}"\\] table tr:nth-child`));
    assert.match(css, new RegExp(`\\[data-h="${band}"\\] \\.check-list`));
  }
  // Calculadora 6x3 en alto medio.
  assert.match(css, /\[data-h="m"\] \.calc-grid[^}]*repeat\(6,1fr\)/s);
  // Rendimiento: modelo envuelve 2 líneas, gráfica cede, discos 4 col.
  assert.match(css, /\.perf-model\{[^}]*white-space:normal[^}]*-webkit-line-clamp:2/s);
  assert.match(css, /\.perf-chart\{flex:1 1 0;min-height:0\}/);
  assert.match(css, /\.perf-disks\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css, /\.perf-big\{font-size:clamp\(32px,12cqw,46px\);white-space:nowrap\}/);
  assert.match(css, /\.widget:has\(>\.perf-card\)\{padding:0\}/);
  // Panel/editor paginan con la grilla efectiva legible.
  assert.match(read('public/js/panel.js'), /readableGrid\(page, orientation, box\)/);
  assert.match(read('public/js/editor.js'), /readableGrid\(page\(\), orient, box\)/);
});

test('v0.28.0 applyGrid anota tamaño real y bandas por widget', () => {
  const child = { dataset: { span: '2x2' }, classList: [] };
  const style = { props: {}, setProperty(k, v) { this.props[k] = v; } };
  const gridEl = { style, dataset: {}, clientWidth: 304, clientHeight: 488,
    children: [child] };
  const page = { grid: { portrait: { cols: 4, rows: 8 } },
    widgets: [{ type: 'perf-memory', span: '4x2' },
      { type: 'perf-network', span: '4x2' }] };
  child.dataset.span = '4x2';
  const cols = applyGrid(gridEl, page, 'portrait');
  assert.equal(cols, 4);
  assert.equal(gridEl.dataset.rows, '4'); // no las 8 declaradas
  assert.ok(Number(child.dataset.hPx) >= 183, `alto ${child.dataset.hPx}`);
  assert.ok(['xs', 's', 'm', 'l'].includes(child.dataset.h));
  assert.ok(['s', 'm', 'l'].includes(child.dataset.w));
  assert.equal(readableRows(panelGridBox({ width: 360, height: 740 }).height), 6);
});
