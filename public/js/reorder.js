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
