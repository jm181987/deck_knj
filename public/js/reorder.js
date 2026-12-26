// Lógica pura de reordenamiento (drag and drop del editor).
// Separada del DOM para poder testearla en Node.

export function moveItem(list, from, to) {
  const next = list.slice();
  if (from < 0 || from >= next.length) return next;
  const clamped = Math.max(0, Math.min(next.length - 1, to));
  const [item] = next.splice(from, 1);
  next.splice(clamped, 0, item);
  return next;
}

// Índice de inserción según la posición del puntero sobre los rectángulos
// de los elementos (en orden de lectura). Devuelve 0..rects.length.
export function insertionIndex(rects, x, y) {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    const centerX = r.left + r.width / 2;
    const centerY = r.top + r.height / 2;
    const sameRow = y >= r.top && y <= r.top + r.height;
    if (y < centerY && !sameRow) return i;
    if (sameRow && x < centerX) return i;
    if (y < r.top) return i;
  }
  return rects.length;
}

// Eliminar módulos con deshacer: lógica pura testeable en Node.
// removeWidget devuelve páginas nuevas + lo necesario para restaurar
// el módulo en su posición exacta (página e índice).
export function removeWidget(pages, pageIndex, widgetId) {
  const page = pages[pageIndex];
  if (!page) return { pages, removed: null };
  const index = page.widgets.findIndex((w) => w.id === widgetId);
  if (index < 0) return { pages, removed: null };
  const next = pages.map((p, i) => (i === pageIndex
    ? { ...p, widgets: p.widgets.filter((w) => w.id !== widgetId) }
    : p));
  return { pages: next, removed: { widget: page.widgets[index], pageIndex, index } };
}
export function restoreWidget(pages, removed) {
  if (!removed?.widget) return pages;
  const pageIndex = Math.min(removed.pageIndex, pages.length - 1);
  if (pageIndex < 0) return pages;
  if (pages[pageIndex].widgets.some((w) => w.id === removed.widget.id)) return pages;
  const next = pages.map((p, i) => {
    if (i !== pageIndex) return p;
    const widgets = p.widgets.slice();
    widgets.splice(Math.min(removed.index, widgets.length), 0, removed.widget);
    return { ...p, widgets };
  });
  return next;
}
// Módulos con datos del dueño: borrar pide confirmación.
const DATA_WIDGETS = new Set(['notes', 'checklist', 'habits', 'counter']);
export function widgetHasUserData(widget) {
  if (!widget) return false;
  if (DATA_WIDGETS.has(widget.type)) return true;
  const p = widget.props || {};
  return Boolean((p.text && String(p.text).trim())
    || (p.body && String(p.body).trim()));
}
