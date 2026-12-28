// Grilla del panel (v0.18.0 sin scroll; v0.23.0 legible de verdad).
//
// Cómo se calcula:
// 1. Columnas: clásico 2 en vertical / 4 en horizontal, o las de la
//    grilla fina de la página por orientación.
// 2. Filas: se simula el empaquetado CSS grid (auto-flow row, spans
//    incluidos) para saber cuántas filas reales ocupan los widgets.
//    Si la grilla fina declara más filas, mandan las declaradas; si los
//    widgets necesitan más, mandan las necesarias. Nunca quedan filas
//    implícitas fuera de pantalla.
// 3. El alto/ancho disponible de la página (ya descontados topbar,
//    puntos, banner y safe areas por el layout flex) se reparte entre
//    columnas/filas con 1fr: la grilla mide exactamente la pantalla.
// 4. Legibilidad primero (v0.23.0): la escala tiene piso legible
//    (fuente base >=13px, secundaria >=11px, valor principal >=18px,
//    botones >=40px). Si la página no entra legible en una pantalla,
//    se pagina internamente (paginateWidgets): menos widgets por
//    pantalla, nunca miniaturizar ni cortar valores principales.
export function parseSpan(span) {
  const m = String(span || '').match(/^(\d{1,2})x(\d{1,2})$/);
  if (!m) return { cols: 1, rows: 1 };
  return {
    cols: Math.max(1, Math.min(12, Number(m[1]))),
    rows: Math.max(1, Math.min(8, Number(m[2]))),
  };
}
export function gridFor(page, orientation) {
  const g = page?.grid?.[orientation];
  if (g && Number(g.cols) >= 1) {
    return { cols: Math.min(12, Number(g.cols)), rows: Math.min(8, Number(g.rows) || 0), fine: true };
  }
  return { cols: orientation === 'landscape' ? 4 : 2, rows: 0, fine: false };
}

export const clamp = (min, value, max) => Math.min(max, Math.max(min, value));

// Simulación del auto-flow row (sparse) de CSS grid: cursor que avanza,
// celdas ocupadas por spans anteriores. Devuelve filas ocupadas y la
// posición de cada widget (útil para tests).
export function packGrid(widgets, cols) {
  const columns = Math.max(1, Math.min(12, Number(cols) || 1));
  const occupied = new Set();
  const placements = [];
  let cursorRow = 0, cursorCol = 0, rows = 0;
  for (const w of widgets || []) {
    const span = parseSpan(w?.span);
    const spanCols = Math.min(span.cols, columns);
    const spanRows = span.rows;
    let placed = null;
    for (let r = cursorRow; !placed; r += 1) {
      const startCol = r === cursorRow ? cursorCol : 0;
      for (let c = startCol; c + spanCols <= columns; c += 1) {
        let free = true;
        for (let dr = 0; dr < spanRows && free; dr += 1) {
          for (let dc = 0; dc < spanCols; dc += 1) {
            if (occupied.has(`${r + dr},${c + dc}`)) { free = false; break; }
          }
        }
        if (free) { placed = { row: r, col: c, spanCols, spanRows }; break; }
      }
    }
    for (let dr = 0; dr < spanRows; dr += 1) {
      for (let dc = 0; dc < spanCols; dc += 1) {
        occupied.add(`${placed.row + dr},${placed.col + dc}`);
      }
    }
    placements.push(placed);
    rows = Math.max(rows, placed.row + spanRows);
    cursorRow = placed.row;
    cursorCol = placed.col + spanCols;
    if (cursorCol >= columns) { cursorRow += 1; cursorCol = 0; }
  }
  return { rows, placements };
}

// Caja útil de la grilla dentro de un viewport: descuenta topbar
// compacta (44), puntos (20), padding de página (8+8) y safe areas.
export const PANEL_CHROME = { topbar: 44, dots: 20, pagePad: 8 };
export function panelGridBox(viewport, safe = {}) {
  const width = Math.max(0, Number(viewport?.width) || 0);
  const height = Math.max(0, Number(viewport?.height) || 0);
  const safeX = (Number(safe.left) || 0) + (Number(safe.right) || 0);
  const safeY = (Number(safe.top) || 0) + (Number(safe.bottom) || 0);
  return {
    width: Math.max(0, width - safeX - PANEL_CHROME.pagePad * 2),
    height: Math.max(0, height - safeY - PANEL_CHROME.topbar
      - PANEL_CHROME.dots - PANEL_CHROME.pagePad * 2),
  };
}

// Pisos de legibilidad (v0.23.0). Una celda más baja que minCellH no
// puede mostrar título + valor principal + secundario sin cortarlos;
// una más angosta que minCellW parte los valores. Con esos pisos, en
// un teléfono típico entran 7 filas verticales / 4 horizontales.
export const READABLE = {
  minCellH: 84, minCellW: 132, minFontPx: 13, minSubPx: 11,
  minBigPx: 18, minButtonPx: 40, gap: 8,
};
// Filas legibles que entran en una caja: alto / (celda mínima + gap).
export function readableRows(height, gap = READABLE.gap) {
  const h = Math.max(0, Number(height) || 0);
  if (!h) return 1;
  return Math.max(1, Math.floor((h + gap) / (READABLE.minCellH + gap)));
}
// ¿La página entra legible en una pantalla? Devuelve diagnóstico:
// filas que ocupa, filas legibles, si está sobrecargada y en cuántas
// pantallas internas se parte.
export function pageReadability(page, orientation, box = null) {
  const { cols, rows: declaredRows } = gridFor(page, orientation);
  const logical = orientation === 'landscape'
    ? { width: 844, height: 390 } : { width: 390, height: 844 };
  const measured = box || panelGridBox(logical);
  const widgets = page?.widgets || [];
  const packed = packGrid(widgets, cols).rows;
  const rows = Math.max(packed, Number(declaredRows) || 0);
  const maxRows = readableRows(measured.height);
  const cellW = cols > 0
    ? (measured.width - READABLE.gap * (cols - 1)) / cols : 0;
  const parts = paginateWidgets(widgets, cols, maxRows);
  return {
    cols, rows, packedRows: packed, maxRows, cellW,
    narrow: cellW > 0 && cellW < READABLE.minCellW,
    overloaded: rows > maxRows || parts.length > 1,
    parts: parts.length,
  };
}
// Parte los widgets en pantallas internas legibles preservando el
// orden: cada parte empaqueta en <= maxRows filas. Un widget más alto
// que maxRows va solo en su parte (no se parte un widget).
export function paginateWidgets(widgets, cols, maxRows) {
  const list = [...(widgets || [])];
  if (!list.length) return [[]];
  const limit = Math.max(1, Number(maxRows) || 1);
  const parts = [];
  let current = [];
  for (const w of list) {
    const candidate = [...current, w];
    if (current.length && packGrid(candidate, cols).rows > limit) {
      parts.push(current);
      current = [w];
    } else {
      current = candidate;
    }
  }
  if (current.length) parts.push(current);
  return parts;
}
// Divide una página sobrecargada en páginas reales (editor): primera
// parte con el nombre original, resto «Nombre 2», «Nombre 3»… usando
// el peor caso vertical (390x844) para que entre legible en el
// teléfono típico. Devuelve null si no hace falta dividir.
export function splitPage(page, box = null) {
  const info = pageReadability(page, 'portrait', box);
  if (!info.overloaded) return null;
  const parts = paginateWidgets(page.widgets || [], info.cols, info.maxRows);
  if (parts.length < 2) return null;
  return parts.map((widgets, i) => ({
    ...page,
    name: i === 0 ? page.name : `${page.name} ${i + 1}`,
    widgets,
  }));
}

// Layout completo para una caja dada: filas, celda, gap y escala fluida.
export function fitLayout({ widgets = [], cols = 2, rows: declaredRows = 0,
  width = 0, height = 0, baseGap = 8 } = {}) {
  const columns = Math.max(1, Math.min(12, Number(cols) || 1));
  const packed = packGrid(widgets, columns).rows;
  const rows = Math.max(1, Number(declaredRows) || 0, packed);
  const boxW = Math.max(0, Number(width) || 0);
  const boxH = Math.max(0, Number(height) || 0);
  const gapBase = clamp(3, Number(baseGap) || 8, 16);
  // Gap fluido: primero con el gap base, después achicado según escala.
  const cellWith = (gap) => ({
    cellW: columns > 0 ? Math.max(0, (boxW - gap * (columns - 1)) / columns) : 0,
    cellH: rows > 0 ? Math.max(0, (boxH - gap * (rows - 1)) / rows) : 0,
  });
  // Span típico chico (percentil 25): un widget 2x2 en celdas de 51px
  // mide 110px de alto, no 51; escalar por celda sola miniaturizaría
  // páginas de widgets grandes. El percentil evita que unos pocos
  // widgets grandes inflen la fuente de los 1x1 densos.
  const spans = (widgets || []).map((w) => parseSpan(w?.span));
  const p25 = (values) => {
    if (!values.length) return 1;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor((sorted.length - 1) * 0.25)];
  };
  const spanRows = p25(spans.map((s) => Math.min(s.rows, 8)));
  const spanCols = p25(spans.map((s) => Math.min(s.cols, columns)));
  const scaleFor = ({ cellW, cellH }, gap) => {
    if (!boxW || !boxH) return 1;
    const effH = cellH * spanRows + gap * (spanRows - 1);
    const effW = cellW * spanCols + gap * (spanCols - 1);
    // Alto manda (es el eje que antes scrolleaba); el ancho entra con
    // raíz para no miniaturizar la grilla fina, donde cada widget
    // ocupa varias celdas angostas.
    return clamp(0.86, Math.min(effH / 94, Math.sqrt(effW / 176)), 1.15);
  };
  let gap = gapBase;
  let cell = cellWith(gap);
  let scale = scaleFor(cell, gap);
  gap = Math.round(clamp(3, gapBase * scale, gapBase) * 10) / 10;
  cell = cellWith(gap);
  scale = scaleFor(cell, gap);
  return {
    cols: columns,
    rows,
    packedRows: packed,
    width: boxW,
    height: boxH,
    gap,
    cellW: cell.cellW,
    cellH: cell.cellH,
    scale: Math.round(scale * 1000) / 1000,
    fontPx: Math.round(clamp(READABLE.minFontPx, 14 * scale, 16.1) * 10) / 10,
    padY: Math.round(clamp(7, 10 * scale, 12) * 10) / 10,
    padX: Math.round(clamp(8, 11 * scale, 13) * 10) / 10,
    // Verificación aritmética: grilla total <= caja (con epsilon).
    totalW: cell.cellW * columns + gap * (columns - 1),
    totalH: cell.cellH * rows + gap * (rows - 1),
    fits: cell.cellW * columns + gap * (columns - 1) <= boxW + 0.01
      && cell.cellH * rows + gap * (rows - 1) <= boxH + 0.01,
    // Legibilidad: celda suficiente y fuente sobre el piso. Si no,
    // la página debe paginarse (paginateWidgets), no achicarse.
    // En grilla fina la celda es angosta pero el widget ocupa varias:
    // manda el tamaño real del widget más chico de la página.
    readable: (widgets || []).every((w) => {
      const sp = parseSpan(w?.span);
      const sc = Math.min(sp.cols, columns);
      return cell.cellW * sc + gap * (sc - 1) >= READABLE.minCellW - 12
        && cell.cellH * sp.rows + gap * (sp.rows - 1) >= READABLE.minCellH - 6;
    }),
    maxRows: readableRows(boxH, gap),
    subPx: Math.round(Math.max(READABLE.minSubPx,
      clamp(READABLE.minFontPx, 14 * scale, 16.1) * 0.92) * 10) / 10,
    bigPx: Math.round(Math.max(READABLE.minBigPx,
      clamp(READABLE.minFontPx, 14 * scale, 16.1) * 1.55) * 10) / 10,
  };
}

// Aplica columnas/filas/escala a un elemento .grid. Si no se pasa caja,
// mide el elemento ya montado; si todavía no está en el DOM, usa el
// tamaño lógico del teléfono para la orientación (la vista previa y el
// primer render quedan cerca, y el refit al montar corrige exacto).
export function applyGrid(gridEl, page, orientation, box = null) {
  const { cols, rows: declaredRows, fine } = gridFor(page, orientation);
  const logical = orientation === 'landscape'
    ? { width: 844, height: 390 } : { width: 390, height: 844 };
  const measured = box || (gridEl?.clientWidth > 0 && gridEl?.clientHeight > 0
    ? { width: gridEl.clientWidth, height: gridEl.clientHeight }
    : panelGridBox(logical));
  let baseGap = 8;
  try {
    const raw = globalThis.getComputedStyle?.(gridEl)
      ?.getPropertyValue('--grid-gap');
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) baseGap = parsed;
  } catch { /* sin DOM: gap base */ }
  const fit = fitLayout({
    widgets: page?.widgets || [], cols, rows: declaredRows,
    width: measured.width, height: measured.height, baseGap,
  });
  gridEl.style.gridTemplateColumns = `repeat(${fit.cols}, minmax(0, 1fr))`;
  gridEl.style.gridTemplateRows = `repeat(${fit.rows}, minmax(0, 1fr))`;
  gridEl.style.setProperty('--fit-scale', String(fit.scale));
  gridEl.style.setProperty('--fit-gap', `${fit.gap}px`);
  gridEl.style.setProperty('--fit-font', `${fit.fontPx}px`);
  gridEl.style.setProperty('--fit-pad-y', `${fit.padY}px`);
  gridEl.style.setProperty('--fit-pad-x', `${fit.padX}px`);
  gridEl.style.setProperty('--fit-cell-h', `${Math.round(fit.cellH)}px`);
  gridEl.dataset.cols = String(fit.cols);
  gridEl.dataset.readable = fit.readable ? '1' : '';
  gridEl.dataset.maxRows = String(fit.maxRows);
  // Tamaño real de cada widget: el CSS adapta el interior (oculta
  // secundarios, resume listas) según la caja, no según el span.
  for (const el of gridEl.children || []) {
    const span = parseSpan(el.dataset?.span
      || [...(el.classList || [])].find((c) => /^span-\d+x\d+$/.test(c))?.slice(5));
    const wPx = fit.cellW * Math.min(span.cols, fit.cols)
      + fit.gap * (Math.min(span.cols, fit.cols) - 1);
    const hPx = fit.cellH * span.rows + fit.gap * (span.rows - 1);
    el.dataset.size = hPx < 104 || wPx < 150 ? 'compact'
      : hPx < 176 ? 'regular' : 'roomy';
    el.dataset.wide = wPx >= 260 ? '1' : '';
  }
  gridEl.dataset.rows = String(fit.rows);
  gridEl.dataset.fine = fine ? '1' : '';
  gridEl.dataset.fitScale = String(fit.scale);
  return fit.cols;
}
export function applySpan(el, span, cols) {
  const s = parseSpan(span);
  el.style.gridColumn = `span ${Math.min(s.cols, cols || s.cols)}`;
  el.style.gridRow = `span ${s.rows}`;
}
export const GRID_PRESETS = [
  { id: 'clasica', label: 'Clásica (2 / 4)', grid: null },
  { id: '4x6', label: '4 × 6 · 8 × 4', grid: { portrait: { cols: 4, rows: 6 }, landscape: { cols: 8, rows: 4 } } },
  { id: '6x8', label: '6 × 8 · 12 × 6', grid: { portrait: { cols: 6, rows: 8 }, landscape: { cols: 12, rows: 6 } } },
  { id: '12x6', label: '12 × 6 (horizontal)', grid: { portrait: { cols: 6, rows: 8 }, landscape: { cols: 12, rows: 6 } } },
];
