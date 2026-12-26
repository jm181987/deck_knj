// Grilla fina (v0.10.0): columnas/filas por página y spans libres.
// Sin grilla en la página = clásico: 2 columnas en vertical, 4 en
// horizontal, filas según contenido. Con grilla: cols/rows por
// orientación (rows 0 = filas libres con alto mínimo).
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
export function applyGrid(gridEl, page, orientation) {
  const { cols, rows, fine } = gridFor(page, orientation);
  gridEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  gridEl.style.gridTemplateRows = rows > 0 ? `repeat(${rows}, 1fr)` : '';
  gridEl.dataset.cols = String(cols);
  gridEl.dataset.fine = fine ? '1' : '';
  return cols;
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
