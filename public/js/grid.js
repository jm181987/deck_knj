// Grilla del panel (v0.18.0: todo entra en pantalla, sin scroll).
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
// 4. Escala fluida: según el tamaño de celda resultante se achican
//    fuente, padding, gap, iconos y botones con clamp (escala
//    0.5..1.15) antes que scrollear. El contenido interno que igual
//    no entra se recorta con ellipsis/overflow hidden, nunca desborda.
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
    return clamp(0.5, Math.min(effH / 94, Math.sqrt(effW / 176)), 1.15);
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
    fontPx: Math.round(clamp(7, 14 * scale, 16.1) * 10) / 10,
    padY: Math.round(clamp(4, 10 * scale, 12) * 10) / 10,
    padX: Math.round(clamp(5, 11 * scale, 13) * 10) / 10,
    // Verificación aritmética: grilla total <= caja (con epsilon).
    totalW: cell.cellW * columns + gap * (columns - 1),
    totalH: cell.cellH * rows + gap * (rows - 1),
    fits: cell.cellW * columns + gap * (columns - 1) <= boxW + 0.01
      && cell.cellH * rows + gap * (rows - 1) <= boxH + 0.01,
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
