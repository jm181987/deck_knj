// Generador QR propio, sin dependencias: modo byte, nivel de corrección M,
// versiones 1-10 (alcanza de sobra para una URL de pairing). Devuelve la
// matriz de módulos y renderiza SVG (editor) o ASCII (consola).

// [totalCodewords, ecPorBloque, [[bloques, dataCodewordsPorBloque], ...]]
const TABLE_M = [
  null,
  [26, 10, [[1, 16]]],
  [44, 16, [[1, 28]]],
  [70, 26, [[1, 44]]],
  [100, 18, [[2, 32]]],
  [134, 24, [[2, 43]]],
  [172, 16, [[4, 27]]],
  [196, 18, [[4, 31]]],
  [242, 22, [[2, 38], [2, 39]]],
  [292, 22, [[3, 36], [2, 37]]],
  [346, 26, [[4, 43], [1, 44]]],
];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const REMAINDER = [0, 0, 7, 7, 7, 7, 7, 0, 0, 0, 0];

// --- Galois GF(256) con polinomio 0x11d ---
const EXP = new Array(512), LOG = new Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x; LOG[x] = i;
  x <<= 1; if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const gmul = (a, b) => (a && b) ? EXP[LOG[a] + LOG[b]] : 0;

function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gmul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gmul(root, 0x02);
  }
  return result;
}
function rsRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift();
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= gmul(coef, factor); });
  }
  return result;
}

function dataCodewords(bytes, version) {
  const [, , groups] = TABLE_M[version];
  const capacity = groups.reduce((n, [count, len]) => n + count * len, 0);
  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // modo byte
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const capacityBits = capacity * 8;
  push(0, Math.min(4, capacityBits - bits.length)); // terminador
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) push(pad, 8);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    out.push(bits.slice(i, i + 8).reduce((n, bit) => (n << 1) | bit, 0));
  }
  return out;
}

function interleave(data, version) {
  const [, ecLen, groups] = TABLE_M[version];
  const divisor = rsDivisor(ecLen);
  const blocks = [];
  let offset = 0;
  for (const [count, len] of groups) {
    for (let i = 0; i < count; i++) {
      const block = data.slice(offset, offset + len);
      offset += len;
      blocks.push({ data: block, ec: rsRemainder(block, divisor) });
    }
  }
  const out = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++) {
    for (const b of blocks) if (i < b.data.length) out.push(b.data[i]);
  }
  for (let i = 0; i < ecLen; i++) {
    for (const b of blocks) out.push(b.ec[i]);
  }
  return out;
}

export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(String(text))];
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    const capacity = TABLE_M[v][2].reduce((n, [c, l]) => n + c * l, 0);
    const needed = 2 + bytes.length + (v === 10 ? 1 : 0);
    if (needed <= capacity) { version = v; break; }
  }
  if (!version) throw new Error('Texto demasiado largo para QR (máx. ~213 bytes)');
  const codewords = interleave(dataCodewords(bytes, version), version);
  const bits = [];
  for (const cw of codewords) for (let i = 7; i >= 0; i--) bits.push((cw >>> i) & 1);
  for (let i = 0; i < REMAINDER[version]; i++) bits.push(0);

  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array(size).fill(null));
  const set = (x, y, dark) => {
    if (x >= 0 && x < size && y >= 0 && y < size) modules[y][x] = dark;
  };

  // Patrones de función
  for (let i = 0; i < size; i++) { // timing
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const centers = ALIGN[version];
  for (const cy of centers) {
    for (const cx of centers) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  // Reservar zonas de formato y versión
  for (let i = 0; i < 9; i++) {
    if (modules[8][i] === null) set(i, 8, false);
    if (modules[i][8] === null) set(8, i, false);
  }
  for (let i = 0; i < 8; i++) {
    set(size - 1 - i, 8, false);
    set(8, size - 1 - i, false);
  }
  set(8, size - 8, true); // módulo oscuro
  if (version >= 7) {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        set(size - 11 + j, i, false);
        set(i, size - 11 + j, false);
      }
    }
  }

  // Colocar datos en zigzag desde abajo a la derecha
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (modules[y][x] === null) {
          modules[y][x] = bitIndex < bits.length ? bits[bitIndex++] === 1 : false;
        }
      }
    }
  }

  const maskBit = (mask, x, y) => {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: { const p = x * y; return p % 2 + p % 3 === 0; }
      case 6: { const p = x * y; return (p % 2 + p % 3) % 2 === 0; }
      case 7: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
      default: return false;
    }
  };
  // Qué módulos son de datos (para aplicar máscara solo ahí): se recalcula
  // con una matriz de función paralela.
  const isFunction = buildFunctionMap(version, size);

  const drawFormat = (grid, mask) => {
    const data = (0b00 << 3) | mask; // EC M = 00
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits15 = ((data << 10) | rem) ^ 0x5412;
    const get = (i) => ((bits15 >>> i) & 1) === 1;
    const put = (x, y, v) => { grid[y][x] = v; };
    for (let i = 0; i <= 5; i++) put(8, i, get(i));
    put(8, 7, get(6));
    put(8, 8, get(7));
    put(7, 8, get(8));
    for (let i = 9; i < 15; i++) put(14 - i, 8, get(i));
    for (let i = 0; i < 8; i++) put(size - 1 - i, 8, get(i));
    for (let i = 8; i < 15; i++) put(8, size - 15 + i, get(i));
    put(8, size - 8, true);
  };
  const drawVersion = (grid) => {
    if (version < 7) return;
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits18 = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits18 >>> i) & 1) === 1;
      grid[Math.floor(i / 3)][size - 11 + (i % 3)] = dark;
      grid[size - 11 + (i % 3)][Math.floor(i / 3)] = dark;
    }
  };

  let best = null, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const grid = modules.map((row) => row.slice());
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!isFunction[y][x] && maskBit(mask, x, y)) grid[y][x] = !grid[y][x];
      }
    }
    drawFormat(grid, mask);
    drawVersion(grid);
    const score = penalty(grid, size);
    if (score < bestScore) { bestScore = score; best = grid; }
  }
  return { version, size, modules: best };
}

export function buildFunctionMap(version, size) {
  const map = Array.from({ length: size }, () => new Array(size).fill(false));
  const mark = (x, y) => {
    if (x >= 0 && x < size && y >= 0 && y < size) map[y][x] = true;
  };
  for (let i = 0; i < size; i++) { mark(i, 6); mark(6, i); }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) mark(cx + dx, cy + dy);
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const centers = ALIGN[version];
  for (const cy of centers) {
    for (const cx of centers) {
      if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(cx + dx, cy + dy);
    }
  }
  for (let i = 0; i < 9; i++) { mark(i, 8); mark(8, i); }
  for (let i = 0; i < 8; i++) { mark(size - 1 - i, 8); mark(8, size - 1 - i); }
  mark(8, size - 8);
  if (version >= 7) {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) { mark(size - 11 + j, i); mark(i, size - 11 + j); }
    }
  }
  return map;
}

function penalty(grid, size) {
  let score = 0;
  const runPenalty = (line) => {
    let run = 1, total = 0;
    for (let i = 1; i < line.length; i++) {
      if (line[i] === line[i - 1]) run++;
      else { if (run >= 5) total += 3 + (run - 5); run = 1; }
    }
    if (run >= 5) total += 3 + (run - 5);
    return total;
  };
  for (let y = 0; y < size; y++) {
    score += runPenalty(grid[y]);
    score += runPenalty(grid.map((row) => row[y]));
  }
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      if (grid[y][x] === grid[y][x + 1] && grid[y][x] === grid[y + 1][x]
        && grid[y][x] === grid[y + 1][x + 1]) score += 3;
    }
  }
  const pattern = [true, false, true, true, true, false, true, false, false, false, false];
  const matches = (line, i, pat) => pat.every((v, j) => line[i + j] === v);
  for (let y = 0; y < size; y++) {
    const row = grid[y], col = grid.map((r) => r[y]);
    for (let i = 0; i + 11 <= size; i++) {
      if (matches(row, i, pattern) || matches(row, i, [...pattern].reverse())) score += 40;
      if (matches(col, i, pattern) || matches(col, i, [...pattern].reverse())) score += 40;
    }
  }
  const dark = grid.flat().filter(Boolean).length;
  const percent = dark * 100 / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

export function qrSvg(text, { module = 8, quiet = 4 } = {}) {
  const { size, modules } = qrMatrix(text);
  const dim = (size + quiet * 2) * module;
  let path = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) {
        path += `M${(x + quiet) * module} ${(y + quiet) * module}h${module}v${module}h-${module}z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" `
    + `width="${dim}" height="${dim}" role="img" aria-label="Código QR de pairing">`
    + `<rect width="${dim}" height="${dim}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

// QR para consola con bloques medios: dos filas de módulos por línea.
export function qrAscii(text) {
  const { size, modules } = qrMatrix(text);
  const quiet = 2;
  const get = (x, y) => (x < 0 || y < 0 || x >= size || y >= size) ? false : modules[y][x];
  const lines = [];
  for (let y = -quiet; y < size + quiet; y += 2) {
    let line = '';
    for (let x = -quiet; x < size + quiet; x++) {
      const top = get(x, y), bottom = get(x, y + 1);
      line += top && bottom ? '█' : top ? '▀' : bottom ? '▄' : ' ';
    }
    lines.push(line.replace(/\s+$/, ''));
  }
  return lines.join('\n');
}
