import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  access, lstat, open, readdir, readlink, stat,
} from 'node:fs/promises';
import {
  chmodSync, constants as fsConstants, existsSync, mkdirSync, readFileSync,
} from 'node:fs';
import { homedir, networkInterfaces, userInfo } from 'node:os';
import { basename, extname, join, posix, win32 } from 'node:path';
import { redactSecrets, writeJsonAtomic } from './robustness.js';

// Lectura total de la PC (v0.24.0): el agente local puede leer cualquier
// ruta del equipo (fuera de home también), ver procesos/servicios/apps/
// red/discos/logs/registro y buscar archivos, SOLO LECTURA. Nada de acá
// escribe, borra ni ejecuta entrada del panel: los comandos de sistema son
// fijos por SO (execFile sin shell) y el único dato variable (la clave de
// registro) viaja por variable de entorno del hijo, nunca interpolado.
//
// Permisos por dispositivo (PcAccessStore, pc-access.json 0600):
//   'none'     -> no ve la PC
//   'read'     -> navegar, vista previa y secciones de sistema
//   'download' -> read + descargar archivos (lo aplica el agente al servir)
//   'control'  -> download + finalizar procesos, abrir y desinstalar
//                 programas (v0.27.0, siempre con confirmación en panel)
// El nivel efectivo además está acotado por los permisos del SO del
// proceso del agente: si el SO niega (EACCES), se devuelve 403 con hint de
// cómo elevar (elevationInfo / elevationHint). Todo acceso queda auditado.
//
// Contrato execImpl (inyectable, mismo que control.js):
//   execImpl(cmd, args, opts) -> Promise<{ ok, stdout, error?, code? }>
//   opts: { timeout, maxBuffer, env } — env son variables EXTRA para el hijo.
// Si el impl devuelve solo { stdout } se asume ok; si rechaza/lanza, es error.

export const PC_LEVELS = ['none', 'read', 'download', 'control'];
const LEVEL_RANK = { none: 0, read: 1, download: 2, control: 3 };

export const SYSTEM_SECTIONS = ['processes', 'services', 'installed', 'env',
  'network', 'disks', 'logs', 'registry'];

export function levelAllows(level, need) {
  return (LEVEL_RANK[level] ?? -1) >= (LEVEL_RANK[need] ?? 99)
    && LEVEL_RANK[need] !== undefined;
}

export function elevationHint(platform = process.platform, elevated = false) {
  if (elevated) {
    return 'El agente ya corre con permisos elevados: puede leer todo lo que el SO permita.';
  }
  if (platform === 'win32') {
    return 'Para leer rutas protegidas, cerrá el agente y volvé a abrirlo como '
      + 'administrador (clic derecho sobre el acceso del agente → «Ejecutar como administrador»).';
  }
  if (platform === 'darwin') {
    return 'Para leer rutas protegidas, relanzá el agente con sudo desde Terminal '
      + 'y/o dale «Acceso total al disco» en Ajustes → Privacidad y seguridad.';
  }
  return 'Para leer rutas protegidas, relanzá el agente con sudo '
    + '(o como root en su servicio systemd) o ajustá los permisos de la carpeta.';
}

const permissionHint = (platform) => elevationHint(platform, false);

function mapFsError(err, path, platform) {
  const code = err?.code || 'ERROR';
  if (code === 'EACCES' || code === 'EPERM') {
    return {
      ok: false, status: 403, code: 'sin-permiso-sistema', path,
      error: `Sin permiso del sistema: ${path}`,
      hint: permissionHint(platform),
    };
  }
  if (code === 'ENOENT') {
    return { ok: false, status: 404, code: 'no-existe', path, error: `No existe: ${path}` };
  }
  if (code === 'ENOTDIR') {
    return { ok: false, status: 400, code: 'no-es-carpeta', path, error: `No es una carpeta: ${path}` };
  }
  if (code === 'EISDIR') {
    return { ok: false, status: 400, code: 'es-carpeta', path, error: `Es una carpeta: ${path}` };
  }
  return {
    ok: false, status: 500, code, path,
    error: `No se pudo leer ${path}: ${String(err?.message || err).split('\n')[0]}`,
  };
}

// ---------------------------------------------------------------- store ---

const AUDIT_CAP = 500;
const clip = (v, n) => (v == null ? null : String(v).slice(0, n));

export class PcAccessStore {
  constructor(dataDir) {
    this.path = join(dataDir, 'pc-access.json');
    mkdirSync(dataDir, { recursive: true });
    this.state = { version: 1, levels: {}, showEnvValues: false, audit: [] };
    this.reload();
  }

  reload() {
    try {
      if (existsSync(this.path)) {
        const raw = JSON.parse(readFileSync(this.path, 'utf8'));
        const levels = {};
        for (const [id, level] of Object.entries(raw?.levels || {})) {
          if (PC_LEVELS.includes(level)) levels[String(id).slice(0, 128)] = level;
        }
        this.state = {
          version: 1,
          levels,
          showEnvValues: raw?.showEnvValues === true,
          audit: Array.isArray(raw?.audit) ? raw.audit.slice(-AUDIT_CAP) : [],
        };
      }
    } catch { /* corrupto: defaults seguros (nadie con acceso), no tumbar el agente */ }
    return this;
  }

  save() {
    writeJsonAtomic(this.path, this.state, { mode: 0o600 });
    try { chmodSync(this.path, 0o600); } catch { /* Windows: ACL del usuario */ }
  }

  get showEnvValues() { return this.state.showEnvValues; }

  levelFor(deviceId) {
    if (!deviceId) return 'none';
    const level = this.state.levels[String(deviceId)];
    return PC_LEVELS.includes(level) ? level : 'none';
  }

  setLevel(deviceId, level) {
    const id = clip(deviceId, 128)?.trim();
    if (!id) return { ok: false, status: 400, error: 'Falta el id de dispositivo.' };
    if (!PC_LEVELS.includes(level)) {
      // v0.27.2: si el editor ofrece un nivel que este agente no conoce,
      // el proceso que corre es más viejo que los archivos del editor
      // (actualización sin reinicio). El error lo dice y sugiere la salida.
      return { ok: false, status: 400, code: 'nivel-invalido',
        error: `Nivel inválido: ${level}. Válidos: ${PC_LEVELS.join(', ')}. `
          + 'Si el editor te ofrece ese nivel, el agente que está corriendo '
          + 'es más viejo que el editor: actualizalo, o reinicialo si ya '
          + 'actualizaste los archivos, y volvé a intentar.',
        hint: 'Editor → Actualización y diagnóstico → «Actualizar ahora», '
          + 'o cerrá Deck KNJ desde la bandeja y volvé a abrirlo.' };
    }
    this.state.levels[id] = level;
    this.save();
    return { ok: true, deviceId: id, level };
  }

  setShowEnvValues(value) {
    this.state.showEnvValues = value === true;
    this.save();
    return { ok: true, showEnvValues: this.state.showEnvValues };
  }

  // Auditoría: nunca debe tumbar el request que la genera.
  record(entry = {}) {
    const clean = {
      at: clip(entry.at, 40) || new Date().toISOString(),
      who: clip(entry.who, 80) || 'desconocido',
      deviceId: clip(entry.deviceId, 128),
      action: clip(entry.action, 80) || 'acceso',
      target: clip(entry.target, 1024),
      ok: entry.ok === true,
      detail: entry.detail == null ? null : redactSecrets(clip(entry.detail, 500)),
    };
    this.state.audit.push(clean);
    this.state.audit = this.state.audit.slice(-AUDIT_CAP);
    try { this.save(); } catch { /* queda en memoria */ }
    return clean;
  }

  audit(limit = 100) {
    const n = Math.max(1, Math.min(AUDIT_CAP, Number(limit) || 100));
    return this.state.audit.slice(-n).reverse().map((e) => ({ ...e }));
  }

  // Olvida el permiso del dispositivo; la auditoría histórica se conserva.
  forgetDevice(deviceId) {
    const id = String(deviceId ?? '');
    const forgotten = id in this.state.levels;
    if (forgotten) { delete this.state.levels[id]; this.save(); }
    return { ok: true, deviceId: id, forgotten };
  }

  // devices: [{id, name}] de AuthStore.listDevices() o ids sueltos.
  // Sin devices, lista los ids con nivel guardado.
  view(devices = []) {
    const list = (Array.isArray(devices) && devices.length)
      ? devices.map((d) => (typeof d === 'string' ? { id: d, name: null } : d))
      : Object.keys(this.state.levels).map((id) => ({ id, name: null }));
    return {
      levels: PC_LEVELS,
      showEnvValues: this.state.showEnvValues,
      devices: list.map((d) => ({
        id: d.id, name: d.name ?? null, level: this.levelFor(d.id),
      })),
      auditCount: this.state.audit.length,
    };
  }
}

// ---------------------------------------------------------------- rutas ---

export function listRoots({ platform = process.platform, existsImpl = existsSync,
  home = homedir() } = {}) {
  if (platform === 'win32') {
    const roots = [];
    for (let c = 65; c <= 90; c += 1) {
      const letter = String.fromCharCode(c);
      const path = `${letter}:\\`;
      let exists = false;
      try { exists = existsImpl(path) === true; } catch { exists = false; }
      if (exists) roots.push({ path, label: `Disco ${letter}:`, kind: 'drive' });
    }
    return roots;
  }
  const roots = [{ path: '/', label: 'Raíz (/)', kind: 'root' }];
  if (home && home !== '/') {
    roots.push({ path: home, label: 'Carpeta personal', kind: 'home' });
  }
  return roots;
}

// Solo rutas absolutas. ~ se expande únicamente como ~/ , ~\ o ~ solo
// (nunca ~usuario). Devuelve { ok:true, path } normalizada (.. resuelto
// dentro de la absoluta) o { ok:false, status:400, error }.
export function resolvePcPath(raw, { platform = process.platform, home = homedir() } = {}) {
  const bad = (error) => ({ ok: false, status: 400, error });
  if (typeof raw !== 'string' || !raw.trim()) return bad('Falta la ruta.');
  if (raw.includes('\0')) return bad('Ruta inválida.');
  let p = raw.trim();
  if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) {
    if (!home) return bad('No se conoce la carpeta personal.');
    p = home + p.slice(1);
  }
  if (platform === 'win32') {
    const drive = /^[a-zA-Z]:[\\/]/.test(p);
    const unc = /^\\\\[^\\/]+[\\/][^\\/]+/.test(p);
    if (!drive && !unc) {
      return bad('La ruta debe ser absoluta (ej.: C:\\Carpeta o \\\\servidor\\recurso).');
    }
    return { ok: true, path: win32.normalize(p.replace(/\//g, '\\')) };
  }
  if (!p.startsWith('/')) return bad('La ruta debe ser absoluta (empieza con /).');
  return { ok: true, path: posix.normalize(p) };
}

const pathApi = (platform) => (platform === 'win32' ? win32 : posix);

function parentOf(path, platform) {
  const api = pathApi(platform);
  const parent = api.dirname(path);
  return parent === path ? null : parent;
}

const modeString = (mode) => (mode & 0o7777).toString(8).padStart(4, '0');

async function entryInfo(dir, dirent, platform) {
  const api = pathApi(platform);
  const path = api.join(dir, dirent.name);
  const type = dirent.isDirectory() ? 'dir'
    : dirent.isSymbolicLink() ? 'symlink'
      : dirent.isFile() ? 'file' : 'other';
  const entry = {
    name: dirent.name, path, type, size: null, modifiedAt: null,
    mode: null, readable: false,
  };
  try {
    const st = await lstat(path);
    entry.size = type === 'file' || type === 'symlink' ? st.size : null;
    entry.modifiedAt = st.mtime.toISOString();
    entry.mode = modeString(st.mode);
  } catch { /* carrera o sin permiso sobre el ítem: queda parcial */ }
  if (type === 'symlink') {
    try { entry.symlinkTarget = await readlink(path); } catch { entry.symlinkTarget = null; }
  }
  try { await access(path, fsConstants.R_OK); entry.readable = true; } catch { /* no */ }
  return entry;
}

// Lista una carpeta (cualquiera, también fuera de home). Carpetas primero,
// luego alfabético. limit acota las entradas devueltas (con total/truncated).
export async function browseDir(rawPath, { limit = 2000, platform = process.platform,
  home = homedir() } = {}) {
  const resolved = resolvePcPath(rawPath, { platform, home });
  if (!resolved.ok) return resolved;
  const path = resolved.path;
  const cap = Math.max(1, Math.min(10000, Number(limit) || 2000));
  let dirents;
  try {
    dirents = await readdir(path, { withFileTypes: true });
  } catch (err) {
    return mapFsError(err, path, platform);
  }
  const rank = (d) => (d.isDirectory() ? 0 : 1);
  dirents.sort((a, b) => rank(a) - rank(b)
    || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const total = dirents.length;
  const entries = await Promise.all(
    dirents.slice(0, cap).map((d) => entryInfo(path, d, platform)));
  return {
    ok: true, path, parent: parentOf(path, platform),
    entries, total, truncated: total > cap, limit: cap,
  };
}

// ------------------------------------------------------------------ mime ---

const MIME = {
  '.txt': 'text/plain', '.log': 'text/plain', '.md': 'text/markdown',
  '.json': 'application/json', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.ts': 'text/plain', '.tsx': 'text/plain', '.jsx': 'text/plain',
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css',
  '.csv': 'text/csv', '.tsv': 'text/tab-separated-values',
  '.xml': 'application/xml', '.yml': 'text/yaml', '.yaml': 'text/yaml',
  '.toml': 'text/plain', '.ini': 'text/plain', '.cfg': 'text/plain',
  '.conf': 'text/plain', '.sh': 'text/x-shellscript', '.bat': 'text/plain',
  '.ps1': 'text/plain', '.py': 'text/x-python', '.sql': 'text/plain',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.avif': 'image/avif',
  '.tif': 'image/tiff', '.tiff': 'image/tiff',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip', '.gz': 'application/gzip', '.tar': 'application/x-tar',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export function mimeFor(path) {
  return MIME[extname(String(path || '')).toLowerCase()] || 'application/octet-stream';
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg',
  '.bmp', '.ico', '.avif', '.tif', '.tiff']);
const TEXT_EXTS = new Set(Object.keys(MIME).filter((e) => MIME[e].startsWith('text/')
  || MIME[e] === 'application/json' || MIME[e] === 'application/xml'));

function kindFor(path, head) {
  const ext = extname(String(path || '')).toLowerCase();
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (ext === '.pdf' || (head && head.subarray(0, 4).toString('latin1') === '%PDF')) return 'pdf';
  if (head && head.includes(0)) return 'binary'; // sniff NUL manda sobre la extensión
  if (TEXT_EXTS.has(ext)) return 'text';
  if (!head || head.length === 0) return 'text';
  // Sin extensión conocida: texto si casi todo es imprimible/UTF-8 válido.
  let weird = 0;
  for (const byte of head) {
    if (byte < 0x09 || (byte > 0x0d && byte < 0x20)) weird += 1;
  }
  return weird / head.length > 0.05 ? 'binary' : 'text';
}

export async function fileMeta(rawPath, { platform = process.platform, home = homedir() } = {}) {
  const resolved = resolvePcPath(rawPath, { platform, home });
  if (!resolved.ok) return resolved;
  const path = resolved.path;
  let lst;
  try { lst = await lstat(path); } catch (err) { return mapFsError(err, path, platform); }
  const isSymlink = lst.isSymbolicLink();
  let st = lst;
  if (isSymlink) { try { st = await stat(path); } catch { /* roto: queda el link */ } }
  const type = st.isDirectory() ? 'dir' : st.isFile() ? 'file'
    : isSymlink ? 'symlink' : 'other';
  let readable = false;
  try { await access(path, fsConstants.R_OK); readable = true; } catch { /* no */ }
  const meta = {
    ok: true, path, name: basename(path) || path, type,
    size: type === 'file' ? st.size : null,
    modifiedAt: st.mtime.toISOString(), createdAt: st.birthtime?.toISOString() || null,
    mode: modeString(lst.mode), readable, isSymlink,
    mime: type === 'file' ? mimeFor(path) : null,
    kind: type === 'dir' ? 'dir' : type === 'file' ? kindFor(path, null) : type,
    parent: parentOf(path, platform),
  };
  if (isSymlink) {
    try { meta.symlinkTarget = await readlink(path); } catch { meta.symlinkTarget = null; }
  }
  return meta;
}

// Vista previa solo-lectura: texto vuelve en `text` (acotado a maxBytes);
// imagen/pdf/binario vuelven sin contenido (el agente lo streamea aparte).
export async function previewFile(rawPath, { maxBytes = 262144,
  platform = process.platform, home = homedir() } = {}) {
  const resolved = resolvePcPath(rawPath, { platform, home });
  if (!resolved.ok) return resolved;
  const path = resolved.path;
  const cap = Math.max(1, Math.min(4 * 1024 * 1024, Number(maxBytes) || 262144));
  let st;
  try { st = await stat(path); } catch (err) { return mapFsError(err, path, platform); }
  if (st.isDirectory()) {
    return { ok: false, status: 400, code: 'es-carpeta', path, error: `Es una carpeta: ${path}` };
  }
  if (!st.isFile()) {
    return { ok: false, status: 400, code: 'no-es-archivo', path, error: `No es un archivo común: ${path}` };
  }
  let handle;
  try {
    handle = await open(path, 'r');
    const toRead = Math.min(st.size, Math.max(cap, Math.min(st.size, 8192)));
    const buffer = Buffer.alloc(toRead);
    const { bytesRead } = toRead
      ? await handle.read(buffer, 0, toRead, 0) : { bytesRead: 0 };
    const head = buffer.subarray(0, bytesRead);
    const kind = kindFor(path, head);
    const base = {
      ok: true, path, name: basename(path), kind, mime: mimeFor(path),
      size: st.size, modifiedAt: st.mtime.toISOString(),
    };
    if (kind !== 'text') return { ...base, truncated: false };
    const slice = head.subarray(0, cap);
    return {
      ...base,
      text: slice.toString('utf8').replace(/^\uFEFF/, ''),
      bytes: slice.length,
      truncated: st.size > slice.length,
    };
  } catch (err) {
    return mapFsError(err, path, platform);
  } finally {
    await handle?.close().catch(() => {});
  }
}

// -------------------------------------------------------------- búsqueda ---

// Búsqueda por nombre (substring, sin distinguir mayúsculas) acotada:
// no sigue symlinks de carpeta, respeta maxVisited/maxResults/maxDepth y
// se puede cancelar. start() devuelve el snapshot enseguida (con id) y el
// trabajo corre en segundo plano; get(id) da el progreso, wait(id) espera.
export class SearchJobs {
  constructor({ keepFinished = 20 } = {}) {
    this.jobs = new Map();
    this.keepFinished = keepFinished;
  }

  start({ root, query, maxVisited = 50000, maxResults = 200, maxDepth = 20,
    platform = process.platform, home = homedir() } = {}) {
    const q = String(query ?? '').trim();
    if (!q) return { ok: false, status: 400, error: 'La búsqueda necesita al menos 1 carácter.' };
    const resolved = resolvePcPath(root, { platform, home });
    if (!resolved.ok) return resolved;
    if (!existsSync(resolved.path)) {
      return { ok: false, status: 404, code: 'no-existe', error: `No existe: ${resolved.path}` };
    }
    const job = {
      id: randomBytes(6).toString('hex'),
      ok: true, status: 'running', root: resolved.path, query: q,
      visited: 0, found: 0, denied: 0, current: resolved.path,
      results: [], truncated: false, truncatedReason: null, error: null,
      startedAt: new Date().toISOString(), finishedAt: null,
      maxVisited: Math.max(1, Math.min(1000000, Number(maxVisited) || 50000)),
      maxResults: Math.max(1, Math.min(5000, Number(maxResults) || 200)),
      maxDepth: Math.max(0, Math.min(100, Number(maxDepth) ?? 20)),
      cancelled: false, platform,
    };
    if (!Number.isFinite(job.maxDepth)) job.maxDepth = 20;
    this.jobs.set(job.id, job);
    job.promise = (async () => {
      await null; // deja cancelar apenas arranca
      try { await this.walk(job); } catch (err) {
        job.status = 'error';
        job.error = String(err?.message || err).split('\n')[0];
      }
      if (job.status === 'running') job.status = job.cancelled ? 'cancelled' : 'done';
      job.finishedAt = new Date().toISOString();
      this.prune();
      return this.snapshot(job);
    })();
    return this.snapshot(job);
  }

  async walk(job) {
    const api = pathApi(job.platform);
    const needle = job.query.toLowerCase();
    const stack = [{ dir: job.root, depth: 0 }];
    // Raíz archivo suelto: se evalúa a sí misma.
    try {
      const rootStat = await lstat(job.root);
      if (!rootStat.isDirectory()) {
        job.visited = 1;
        if (basename(job.root).toLowerCase().includes(needle)) {
          job.results.push({
            name: basename(job.root), path: job.root, type: 'file',
            size: rootStat.size, modifiedAt: rootStat.mtime.toISOString(),
          });
          job.found = 1;
        }
        return;
      }
    } catch { /* el readdir de abajo reporta */ }
    while (stack.length) {
      if (job.cancelled) return;
      const { dir, depth } = stack.pop();
      job.current = dir;
      let dirents;
      try {
        dirents = await readdir(dir, { withFileTypes: true });
      } catch {
        job.denied += 1;
        continue;
      }
      for (const dirent of dirents) {
        if (job.cancelled) return;
        job.visited += 1;
        if (job.visited > job.maxVisited) {
          job.truncated = true; job.truncatedReason = 'maxVisited';
          return;
        }
        const path = api.join(dir, dirent.name);
        const type = dirent.isDirectory() ? 'dir'
          : dirent.isSymbolicLink() ? 'symlink'
            : dirent.isFile() ? 'file' : 'other';
        if (dirent.name.toLowerCase().includes(needle)) {
          let size = null; let modifiedAt = null;
          try {
            const st = await lstat(path);
            size = type === 'file' || type === 'symlink' ? st.size : null;
            modifiedAt = st.mtime.toISOString();
          } catch { /* parcial */ }
          job.results.push({ name: dirent.name, path, type, size, modifiedAt });
          job.found = job.results.length;
          if (job.results.length >= job.maxResults) {
            job.truncated = true; job.truncatedReason = 'maxResults';
            return;
          }
        }
        if (type === 'dir' && depth < job.maxDepth) {
          stack.push({ dir: path, depth: depth + 1 });
        }
        if (job.visited % 400 === 0) {
          await new Promise((r) => { setImmediate(r); }); // progreso/cancelación
        }
      }
    }
  }

  snapshot(job) {
    if (!job) return null;
    const { promise, cancelled, platform, ...rest } = job;
    return { ...rest, results: job.results.map((r) => ({ ...r })) };
  }

  get(id) {
    const job = this.jobs.get(String(id ?? ''));
    return job ? this.snapshot(job) : null;
  }

  cancel(id) {
    const job = this.jobs.get(String(id ?? ''));
    if (!job) return null;
    if (job.status === 'running') job.cancelled = true;
    return this.snapshot(job);
  }

  async wait(id) {
    const job = this.jobs.get(String(id ?? ''));
    if (!job) return null;
    await job.promise;
    return this.snapshot(job);
  }

  prune() {
    const finished = [...this.jobs.values()].filter((j) => j.status !== 'running');
    for (const job of finished.slice(0, Math.max(0, finished.length - this.keepFinished))) {
      this.jobs.delete(job.id);
    }
  }
}

export const createSearchManager = (opts) => new SearchJobs(opts);

// --------------------------------------------------------------- sistema ---

function defaultExec(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, {
      timeout: opts.timeout ?? 15000,
      maxBuffer: opts.maxBuffer ?? 4 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, ...(opts.env || {}) },
    }, (err, stdout) => {
      if (!err) return resolve({ ok: true, stdout: String(stdout || '') });
      resolve({
        ok: false, code: err.code ?? null, stdout: String(stdout || ''),
        error: String(err.message || err).split('\n')[0],
      });
    });
  });
}

async function run(execImpl, cmd, args, opts = {}) {
  try {
    const r = await execImpl(cmd, args, {
      timeout: opts.timeout ?? 15000,
      maxBuffer: 4 * 1024 * 1024,
      ...(opts.env ? { env: opts.env } : {}),
    });
    if (r && r.ok === false) {
      return { ok: false, stdout: String(r.stdout || ''), error: r.error || `${cmd} falló` };
    }
    return { ok: true, stdout: String(r?.stdout ?? '') };
  } catch (err) {
    return { ok: false, stdout: '', error: String(err?.message || err).split('\n')[0] };
  }
}

const ps = (script) => ['powershell.exe',
  ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script]];
const psJson = (script) => ps(`${script} | ConvertTo-Json -Compress -Depth 4`);

function parseJsonItems(stdout) {
  const text = String(stdout || '').trim();
  if (!text) return [];
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [parsed];
}

const capItems = (items, cap) => ({
  items: items.slice(0, cap), total: items.length, truncated: items.length > cap,
});
const capText = (text, cap = 32768) => ({
  text: String(text || '').slice(0, cap),
  truncated: String(text || '').length > cap,
});

const SENSITIVE_ENV = /(KEY|TOKEN|SECRET|PASS|AUTH|CREDENTIAL|PRIVATE|SESSION|COOKIE)/i;
export const isSensitiveEnvName = (name) => SENSITIVE_ENV.test(String(name || ''));

function envSection(env, showEnvValues) {
  const items = Object.keys(env || {}).sort().map((name) => {
    const value = String(env[name] ?? '');
    // Nombre sensible o credencial embebida en una URL (http://user:pass@…)
    const sensitive = isSensitiveEnvName(name) || /:\/\/[^/@\s]+:[^/@\s]+@/.test(value);
    const masked = sensitive && !showEnvValues;
    return { name, value: masked ? '••••••' : value, masked };
  });
  return {
    items, total: items.length, truncated: false,
    note: 'Entorno del proceso del agente Deck KNJ (no de todo el sistema). '
      + (showEnvValues ? 'Valores sensibles visibles por configuración.'
        : 'Valores sensibles enmascarados; se pueden mostrar desde el editor.'),
  };
}

// Clave de registro: solo lectura, hive conocido, sin comodines ni
// caracteres de shell/script. Igual viaja por env, nunca interpolada.
export function validateRegistryKey(raw) {
  const key = String(raw ?? '').trim().replace(/\//g, '\\').replace(/\\+$/, '');
  if (!key || key.length > 512) return { ok: false, status: 400, error: 'Falta la clave de registro.' };
  if (!/^HK(LM|CU|CR|U|CC)(\\[^\\:*?"<>|;$`'\s][^\\:*?"<>|;$`']*)*$/i.test(key)) {
    return {
      ok: false, status: 400,
      error: 'Clave inválida. Ejemplo: HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion',
    };
  }
  return { ok: true, key: key.replace(/^hk(lm|cu|cr|u|cc)/i, (m) => m.toUpperCase()) };
}

const REGISTRY_SCRIPT = [
  "$k=$env:DECK_KNJ_REG_KEY",
  "$map=@{HKLM='HKEY_LOCAL_MACHINE';HKCU='HKEY_CURRENT_USER';HKCR='HKEY_CLASSES_ROOT';HKU='HKEY_USERS';HKCC='HKEY_CURRENT_CONFIG'}",
  "$i=$k.IndexOf('\\')",
  "$hive=if($i -ge 0){$k.Substring(0,$i)}else{$k}",
  "$rest=if($i -ge 0){$k.Substring($i)}else{''}",
  "$item=Get-Item -LiteralPath ('Registry::'+$map[$hive]+$rest) -ErrorAction Stop",
  '$values=@($item.GetValueNames() | ForEach-Object {'
    + ' $v=$item.GetValue($_);'
    + " if($v -is [byte[]]){$v=[Convert]::ToBase64String($v)}"
    + ' elseif($v -is [array]){$v=($v -join \', \')}'
    + ' [pscustomobject]@{name=if($_){$_}else{\'(Predeterminado)\'};'
    + ' type=$item.GetValueKind($_).ToString(); value=[string]$v} })',
  '[pscustomobject]@{key=$k; values=$values; subkeys=@($item.GetSubKeyNames())}',
].join('; ');

const WIN_SCRIPTS = {
  processes: 'Get-CimInstance Win32_Process | Sort-Object WorkingSetSize -Descending'
    + ' | Select-Object -First 300 @{n=\'pid\';e={$_.ProcessId}},'
    + '@{n=\'ppid\';e={$_.ParentProcessId}},@{n=\'name\';e={$_.Name}},'
    + '@{n=\'path\';e={$_.ExecutablePath}},@{n=\'commandLine\';e={$_.CommandLine}},'
    + '@{n=\'workingSetMB\';e={[math]::Round($_.WorkingSetSize/1MB,1)}},'
    + '@{n=\'cpuSeconds\';e={[math]::Round(($_.KernelModeTime+$_.UserModeTime)/1e7,1)}}',
  services: 'Get-Service | Select-Object @{n=\'name\';e={$_.Name}},'
    + '@{n=\'displayName\';e={$_.DisplayName}},@{n=\'status\';e={$_.Status.ToString()}},'
    + '@{n=\'startType\';e={$_.StartType.ToString()}}',
  installed: '@(\'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\','
    + '\'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\','
    + '\'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*\')'
    + ' | ForEach-Object { Get-ItemProperty $_ -ErrorAction SilentlyContinue }'
    + ' | Where-Object DisplayName | Select-Object @{n=\'name\';e={$_.DisplayName}},'
    + '@{n=\'version\';e={$_.DisplayVersion}},@{n=\'publisher\';e={$_.Publisher}},'
    + '@{n=\'installDate\';e={$_.InstallDate}}',
  network: '@(Get-NetTCPConnection -ErrorAction SilentlyContinue | Select-Object'
    + ' @{n=\'protocol\';e={\'TCP\'}},@{n=\'localAddress\';e={$_.LocalAddress}},'
    + '@{n=\'localPort\';e={$_.LocalPort}},@{n=\'remoteAddress\';e={$_.RemoteAddress}},'
    + '@{n=\'remotePort\';e={$_.RemotePort}},@{n=\'state\';e={$_.State.ToString()}},'
    + '@{n=\'pid\';e={$_.OwningProcess}})'
    + ' + @(Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Select-Object'
    + ' @{n=\'protocol\';e={\'UDP\'}},@{n=\'localAddress\';e={$_.LocalAddress}},'
    + '@{n=\'localPort\';e={$_.LocalPort}},@{n=\'remoteAddress\';e={$null}},'
    + '@{n=\'remotePort\';e={$null}},@{n=\'state\';e={\'Listen\'}},'
    + '@{n=\'pid\';e={$_.OwningProcess}})'
    + ' | Select-Object -First 500',
  disks: 'Get-CimInstance Win32_LogicalDisk | Select-Object'
    + ' @{n=\'deviceId\';e={$_.DeviceID}},@{n=\'volumeName\';e={$_.VolumeName}},'
    + '@{n=\'fileSystem\';e={$_.FileSystem}},@{n=\'sizeBytes\';e={$_.Size}},'
    + '@{n=\'freeBytes\';e={$_.FreeSpace}},@{n=\'driveType\';e={$_.DriveType}}',
  logs: 'Get-WinEvent -LogName System -MaxEvents 100 -ErrorAction Stop'
    + ' | Select-Object @{n=\'time\';e={$_.TimeCreated.ToString(\'o\')}},'
    + '@{n=\'id\';e={$_.Id}},@{n=\'level\';e={$_.LevelDisplayName}},'
    + '@{n=\'provider\';e={$_.ProviderName}},@{n=\'message\';e={$_.Message}}',
};

function parsePs(stdout) {
  const items = [];
  for (const line of String(stdout).split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s+(.+)$/);
    if (!m) continue;
    const command = m[8].trim();
    items.push({
      pid: Number(m[1]), ppid: Number(m[2]), user: m[3],
      cpuPercent: Number(m[4]), memPercent: Number(m[5]), rssKB: Number(m[6]),
      elapsed: m[7], name: basename(command.split(/\s+/)[0].replace(/^\[|\]$/g, '')),
      command,
    });
  }
  return items.sort((a, b) => b.rssKB - a.rssKB);
}

function parseDf(stdout) {
  const items = [];
  for (const line of String(stdout).split('\n').slice(1)) {
    const m = line.trim().match(/^(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)%\s+(.+)$/);
    if (!m) continue;
    items.push({
      filesystem: m[1], sizeKB: Number(m[2]), usedKB: Number(m[3]),
      availableKB: Number(m[4]), usedPercent: Number(m[5]), mount: m[6].trim(),
    });
  }
  return items;
}

function parseSs(stdout) {
  const items = [];
  for (const line of String(stdout).split('\n').slice(1)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) continue;
    const [protocol, state, , , local, remote, ...rest] = parts;
    const splitAddr = (a) => {
      const i = String(a || '').lastIndexOf(':');
      return i < 0 ? { address: a || null, port: null }
        : { address: a.slice(0, i), port: Number(a.slice(i + 1)) || null };
    };
    const l = splitAddr(local); const r = splitAddr(remote);
    items.push({
      protocol: protocol.toUpperCase(), state,
      localAddress: l.address, localPort: l.port,
      remoteAddress: r.address, remotePort: r.port,
      process: rest.join(' ') || null,
    });
  }
  return items;
}

function interfacesList() {
  const out = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const a of addrs || []) {
      out.push({
        interface: name, address: a.address, family: a.family,
        netmask: a.netmask, mac: a.mac, internal: a.internal,
      });
    }
  }
  return out;
}

async function tailFile(path, maxBytes = 65536) {
  const handle = await open(path, 'r');
  try {
    const st = await handle.stat();
    const start = Math.max(0, st.size - maxBytes);
    const buffer = Buffer.alloc(st.size - start);
    const { bytesRead } = buffer.length
      ? await handle.read(buffer, 0, buffer.length, start) : { bytesRead: 0 };
    return buffer.subarray(0, bytesRead).toString('utf8');
  } finally {
    await handle.close().catch(() => {});
  }
}

const linesToItems = (text, cap = 200) => String(text || '')
  .split('\n').filter((l) => l.trim()).slice(-cap).map((line) => ({ text: line }));

async function winSection(section, ctx) {
  if (section === 'registry') {
    const valid = validateRegistryKey(ctx.registryKey);
    if (!valid.ok) return valid;
    const [cmd, args] = psJson(REGISTRY_SCRIPT);
    const r = await run(ctx.execImpl, cmd, args,
      { timeout: ctx.timeoutMs, env: { DECK_KNJ_REG_KEY: valid.key } });
    if (!r.ok) {
      return { ok: false, status: 404, error: `No se pudo leer la clave ${valid.key}: ${r.error}`, hint: permissionHint('win32') };
    }
    try {
      const [parsed] = parseJsonItems(r.stdout);
      const values = (parsed?.values || []).map((v) => ({
        name: v.name, type: v.type, value: clip(v.value, 2000),
      }));
      return {
        key: valid.key, ...capItems(values, 500),
        subkeys: (parsed?.subkeys || []).slice(0, 500),
        note: 'Registro en solo lectura.',
      };
    } catch {
      return { ok: false, error: 'Respuesta inesperada al leer el registro.' };
    }
  }
  const [cmd, args] = psJson(WIN_SCRIPTS[section]);
  const r = await run(ctx.execImpl, cmd, args, { timeout: ctx.timeoutMs });
  if (!r.ok) return { ok: false, error: r.error, hint: permissionHint('win32') };
  let items;
  try { items = parseJsonItems(r.stdout); } catch {
    return { ok: false, error: 'Respuesta inesperada de PowerShell.' };
  }
  if (section === 'installed') {
    const seen = new Set();
    items = items.filter((i) => {
      const k = `${i.name}|${i.version || ''}`;
      if (seen.has(k)) return false;
      seen.add(k); return true;
    }).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    return capItems(items, 1000);
  }
  if (section === 'disks') {
    items = items.map((d) => ({
      ...d,
      usedBytes: d.sizeBytes != null && d.freeBytes != null ? d.sizeBytes - d.freeBytes : null,
      usedPercent: d.sizeBytes ? Math.round(((d.sizeBytes - d.freeBytes) / d.sizeBytes) * 100) : null,
    }));
  }
  if (section === 'logs') {
    items = items.map((l) => ({ ...l, message: clip(l.message, 500) }));
  }
  if (section === 'network') return { ...capItems(items, 500), interfaces: interfacesList() };
  return capItems(items, section === 'services' ? 1000 : 500);
}

async function linuxSection(section, ctx) {
  const { execImpl, timeoutMs } = ctx;
  const fail = (error) => ({ ok: false, error, hint: permissionHint('linux') });
  if (section === 'processes') {
    const r = await run(execImpl, 'ps',
      ['-eo', 'pid=,ppid=,user=,%cpu=,%mem=,rss=,etime=,args='], { timeout: timeoutMs });
    if (!r.ok) return fail(r.error);
    return capItems(parsePs(r.stdout), 300);
  }
  if (section === 'services') {
    const r = await run(execImpl, 'systemctl',
      ['list-units', '--type=service', '--all', '--no-pager', '--no-legend', '--plain'],
      { timeout: timeoutMs });
    if (!r.ok) return fail(`systemctl: ${r.error}`);
    const items = [];
    for (const line of r.stdout.split('\n')) {
      const m = line.trim().match(/^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s*(.*)$/);
      if (m) {
        items.push({
          name: m[1], load: m[2], status: m[3], sub: m[4], description: m[5] || null,
        });
      }
    }
    return capItems(items, 1000);
  }
  if (section === 'installed') {
    let r = await run(execImpl, 'dpkg-query',
      ['-W', '-f=${Package}\t${Version}\t${Architecture}\n'], { timeout: timeoutMs });
    if (!r.ok) {
      r = await run(execImpl, 'rpm',
        ['-qa', '--qf', '%{NAME}\t%{VERSION}-%{RELEASE}\t%{ARCH}\n'], { timeout: timeoutMs });
    }
    if (!r.ok) return fail(`Ni dpkg-query ni rpm respondieron: ${r.error}`);
    const items = r.stdout.split('\n').filter(Boolean).map((line) => {
      const [name, version, arch] = line.split('\t');
      return { name, version: version || null, arch: arch || null };
    }).sort((a, b) => a.name.localeCompare(b.name));
    return capItems(items, 2000);
  }
  if (section === 'network') {
    let r = await run(execImpl, 'ss', ['-tulnp'], { timeout: timeoutMs });
    if (!r.ok) r = await run(execImpl, 'ss', ['-tuln'], { timeout: timeoutMs });
    if (!r.ok) {
      const n = await run(execImpl, 'netstat', ['-tulnp'], { timeout: timeoutMs });
      if (!n.ok) return fail(`ss/netstat: ${r.error}`);
      return { items: [], total: 0, truncated: false, interfaces: interfacesList(), ...capText(n.stdout) };
    }
    return { ...capItems(parseSs(r.stdout), 500), interfaces: interfacesList() };
  }
  if (section === 'disks') {
    const r = await run(execImpl, 'df', ['-kP'], { timeout: timeoutMs });
    if (!r.ok) return fail(r.error);
    const out = capItems(parseDf(r.stdout), 200);
    const lsblk = await run(execImpl, 'lsblk',
      ['-J', '-o', 'NAME,SIZE,TYPE,MOUNTPOINT,MODEL'], { timeout: timeoutMs });
    if (lsblk.ok) {
      try { out.blockDevices = JSON.parse(lsblk.stdout)?.blockdevices || []; } catch { /* opcional */ }
    }
    return out;
  }
  if (section === 'logs') {
    const r = await run(execImpl, 'journalctl',
      ['-n', '200', '--no-pager', '-o', 'short-iso'], { timeout: timeoutMs });
    if (r.ok && r.stdout.trim()) {
      return { items: linesToItems(r.stdout), ...capText(r.stdout) };
    }
    for (const path of ['/var/log/syslog', '/var/log/messages']) {
      try {
        const text = await tailFile(path);
        return { items: linesToItems(text), ...capText(text), note: `Cola de ${path}` };
      } catch { /* siguiente */ }
    }
    return fail(`Sin acceso a journalctl ni a /var/log: ${r.error || 'sin datos'}`);
  }
  return fail(`Sección no soportada en Linux: ${section}`);
}

async function macSection(section, ctx) {
  const { execImpl, timeoutMs, home } = ctx;
  const fail = (error) => ({ ok: false, error, hint: permissionHint('darwin') });
  if (section === 'processes') {
    const r = await run(execImpl, 'ps',
      ['-axo', 'pid=,ppid=,user=,%cpu=,%mem=,rss=,etime=,command='], { timeout: timeoutMs });
    if (!r.ok) return fail(r.error);
    return capItems(parsePs(r.stdout), 300);
  }
  if (section === 'services') {
    const r = await run(execImpl, 'launchctl', ['list'], { timeout: timeoutMs });
    if (!r.ok) return fail(r.error);
    const items = [];
    for (const line of r.stdout.split('\n').slice(1)) {
      const m = line.trim().match(/^(\S+)\s+(\S+)\s+(.+)$/);
      if (m) {
        items.push({
          pid: m[1] === '-' ? null : Number(m[1]) || null,
          status: m[2], name: m[3].trim(),
        });
      }
    }
    return capItems(items, 1000);
  }
  if (section === 'installed') {
    const items = [];
    for (const dir of ['/Applications', join(home, 'Applications')]) {
      try {
        for (const name of await readdir(dir)) {
          if (name.endsWith('.app')) {
            items.push({ name: name.replace(/\.app$/, ''), path: join(dir, name) });
          }
        }
      } catch { /* carpeta ausente o sin permiso */ }
    }
    items.sort((a, b) => a.name.localeCompare(b.name));
    return { ...capItems(items, 1000), note: 'Apps en /Applications y ~/Applications.' };
  }
  if (section === 'network') {
    const r = await run(execImpl, 'lsof', ['-i', '-P', '-n'], { timeout: timeoutMs });
    if (!r.ok) {
      const n = await run(execImpl, 'netstat', ['-an'], { timeout: timeoutMs });
      if (!n.ok) return fail(`lsof/netstat: ${r.error}`);
      return { items: [], total: 0, truncated: false, interfaces: interfacesList(), ...capText(n.stdout) };
    }
    const items = [];
    for (const line of r.stdout.split('\n').slice(1)) {
      const m = line.trim().match(/^(\S+)\s+(\d+)\s+(\S+)\s+\S+\s+\S+\s+\S+\s+\S+\s+(\S+)\s+(\S+)(?:\s+\((\w+)\))?/);
      if (m) {
        items.push({
          process: m[1], pid: Number(m[2]), user: m[3], protocol: m[4],
          name: m[5], state: m[6] || null,
        });
      }
    }
    return { ...capItems(items, 500), interfaces: interfacesList() };
  }
  if (section === 'disks') {
    const r = await run(execImpl, 'df', ['-kP'], { timeout: timeoutMs });
    if (!r.ok) return fail(r.error);
    return capItems(parseDf(r.stdout), 200);
  }
  if (section === 'logs') {
    try {
      const text = await tailFile('/var/log/system.log');
      return { items: linesToItems(text), ...capText(text), note: 'Cola de /var/log/system.log' };
    } catch { /* probar log show */ }
    const r = await run(execImpl, 'log',
      ['show', '--last', '30m', '--style', 'syslog'], { timeout: Math.max(timeoutMs, 30000) });
    if (!r.ok) return fail(`Sin acceso a /var/log/system.log ni a log show: ${r.error}`);
    return { items: linesToItems(r.stdout), ...capText(r.stdout) };
  }
  return fail(`Sección no soportada en macOS: ${section}`);
}

// Sección de sistema en solo lectura. Nunca lanza: todo error vuelve
// { ok:false, error, hint? }. Éxito: { ok:true, section, platform, items,
// total, truncated, text?, note?, interfaces?, subkeys?, key?, generatedAt }
export async function systemSection(section, {
  platform = process.platform, execImpl = defaultExec, env = process.env,
  showEnvValues = false, registryKey = null, home = homedir(), timeoutMs = 15000,
} = {}) {
  const base = { section, platform, generatedAt: new Date().toISOString() };
  try {
    if (!SYSTEM_SECTIONS.includes(section)) {
      return { ...base, ok: false, status: 400, error: `Sección inválida: ${section}. Válidas: ${SYSTEM_SECTIONS.join(', ')}.` };
    }
    if (section === 'env') return { ...base, ok: true, ...envSection(env, showEnvValues) };
    if (section === 'registry' && platform !== 'win32') {
      return {
        ...base, ok: false, status: 400,
        error: 'El registro solo existe en Windows.',
        hint: 'En Linux/macOS la configuración vive en archivos (navegalos desde Archivos).',
      };
    }
    const ctx = { execImpl, timeoutMs, registryKey, home };
    const result = platform === 'win32' ? await winSection(section, ctx)
      : platform === 'darwin' ? await macSection(section, ctx)
        : await linuxSection(section, ctx);
    return { ...base, ok: result.ok !== false, ...result };
  } catch (err) {
    return { ...base, ok: false, error: String(err?.message || err).split('\n')[0], hint: permissionHint(platform) };
  }
}

// ¿El agente corre elevado? { ok, elevated: bool|null, platform, user, hint }
// elevated null = no se pudo determinar. Cacheable por el agente.
export async function elevationInfo({
  platform = process.platform, execImpl = defaultExec,
  getuid = (typeof process.getuid === 'function' ? () => process.getuid() : null),
  env = process.env, timeoutMs = 10000,
} = {}) {
  let user = env.USER || env.USERNAME || env.LOGNAME || null;
  if (!user) { try { user = userInfo().username; } catch { user = null; } }
  if (platform === 'win32') {
    const [cmd, args] = psJson(
      '$id=[Security.Principal.WindowsIdentity]::GetCurrent();'
      + ' $p=New-Object Security.Principal.WindowsPrincipal($id);'
      + ' [pscustomobject]@{elevated=$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator);'
      + ' user=$id.Name}');
    const r = await run(execImpl, cmd, args, { timeout: timeoutMs });
    if (r.ok) {
      try {
        const [parsed] = parseJsonItems(r.stdout);
        const elevated = parsed?.elevated === true;
        return {
          ok: true, elevated, platform, user: parsed?.user || user,
          hint: elevationHint(platform, elevated),
        };
      } catch { /* cae a null */ }
    }
    return { ok: true, elevated: null, platform, user, hint: elevationHint(platform, false) };
  }
  let elevated = null;
  try { if (getuid) elevated = getuid() === 0; } catch { elevated = null; }
  return {
    ok: true, elevated, platform, user,
    hint: elevationHint(platform, elevated === true),
  };
}
