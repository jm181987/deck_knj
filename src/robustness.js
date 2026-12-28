import {
  appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync,
  readdirSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

// Robustez local-first (v0.20.0): logs rotados sin secretos, backups
// automáticos/restaurables, recuperación de JSON corrupto, guardas de
// proceso y escucha con puerto alternativo. Todo vive en el data dir de
// cada persona; nada sale de su agente.

export const DATA_FILES = [
  'config.json', 'state.json', 'ai-state.json', 'automation.json', 'obs.json',
  'connections.json', 'pc-access.json',
];

const SECRET_PATTERNS = [
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redactado]'],
  [/\b(api[_-]?key|access[_-]?token|admin[_-]?token|token|password|passwd|secret|authorization)\b\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1=[redactado]'],
  [/\b(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{12,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g, '[redactado]'],
  [/([?&](?:token|key|secret|password)=)[^&\s]+/gi, '$1[redactado]'],
];

export function redactSecrets(value) {
  let text = String(value ?? '');
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

function safeMeta(meta) {
  if (!meta || typeof meta !== 'object') return undefined;
  const out = {};
  for (const [key, value] of Object.entries(meta).slice(0, 12)) {
    if (/token|password|secret|api[_-]?key|authorization/i.test(key)) {
      out[key] = '[redactado]';
    } else if (value instanceof Error) {
      out[key] = redactSecrets(value.message);
    } else if (['string', 'number', 'boolean'].includes(typeof value) || value == null) {
      out[key] = typeof value === 'string' ? redactSecrets(value).slice(0, 500) : value;
    } else {
      out[key] = redactSecrets(JSON.stringify(value)).slice(0, 500);
    }
  }
  return out;
}

export class AgentLog {
  constructor(dataDir, { maxBytes = 256 * 1024, memory = 200 } = {}) {
    this.dir = join(dataDir, 'logs');
    this.path = join(this.dir, 'agent.log');
    this.maxBytes = maxBytes;
    this.memory = memory;
    this.entries = [];
    mkdirSync(this.dir, { recursive: true });
    this.loadTail();
  }
  loadTail() {
    try {
      if (!existsSync(this.path)) return;
      const lines = readFileSync(this.path, 'utf8').trim().split('\n').filter(Boolean);
      this.entries = lines.slice(-this.memory).map((line) => {
        try { return JSON.parse(line); } catch { return null; }
      }).filter(Boolean);
    } catch { this.entries = []; }
  }
  rotateIfNeeded(nextBytes) {
    try {
      if (!existsSync(this.path)) return;
      if (statSync(this.path).size + nextBytes <= this.maxBytes) return;
      rmSync(`${this.path}.2`, { force: true });
      if (existsSync(`${this.path}.1`)) renameSync(`${this.path}.1`, `${this.path}.2`);
      renameSync(this.path, `${this.path}.1`);
    } catch { /* log nunca debe tumbar el agente */ }
  }
  log(level, message, meta = undefined) {
    const entry = {
      at: new Date().toISOString(),
      level: ['info', 'warn', 'error'].includes(level) ? level : 'info',
      message: redactSecrets(message).slice(0, 1000),
      ...(safeMeta(meta) ? { meta: safeMeta(meta) } : {}),
    };
    this.entries.push(entry);
    this.entries = this.entries.slice(-this.memory);
    try {
      const line = `${JSON.stringify(entry)}\n`;
      this.rotateIfNeeded(Buffer.byteLength(line));
      appendFileSync(this.path, line, { mode: 0o600 });
    } catch { /* memoria alcanza para el editor */ }
    return entry;
  }
  info(message, meta) { return this.log('info', message, meta); }
  warn(message, meta) { return this.log('warn', message, meta); }
  error(message, meta) { return this.log('error', message, meta); }
  list(limit = 100) {
    const n = Math.max(1, Math.min(200, Number(limit) || 100));
    return this.entries.slice(-n).reverse();
  }
  errorCount(sinceMs = 24 * 3600_000) {
    const since = Date.now() - sinceMs;
    return this.entries.filter((e) => e.level === 'error'
      && Date.parse(e.at) >= since).length;
  }
  clear() {
    this.entries = [];
    try {
      writeFileSync(this.path, '', { mode: 0o600 });
      rmSync(`${this.path}.1`, { force: true });
      rmSync(`${this.path}.2`, { force: true });
    } catch { /* sin disco: memoria ya limpia */ }
    return true;
  }
}

export function writeJsonAtomic(path, value, { mode = undefined } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n',
    mode ? { mode } : undefined);
  renameSync(tmp, path);
}

const stamp = (date = new Date()) => date.toISOString()
  .replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');

export class BackupStore {
  constructor(dataDir, { keep = 10, log = null } = {}) {
    this.dataDir = dataDir;
    this.dir = join(dataDir, 'backups');
    this.keep = keep;
    this.log = log;
    mkdirSync(this.dir, { recursive: true });
  }
  list() {
    try {
      return readdirSync(this.dir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && /^backup-[a-zA-Z0-9_-]+$/.test(e.name))
        .map((e) => {
          const path = join(this.dir, e.name);
          let meta = {};
          try { meta = JSON.parse(readFileSync(join(path, 'backup.json'), 'utf8')); }
          catch { meta = {}; }
          const files = DATA_FILES.filter((f) => existsSync(join(path, f)));
          let size = 0;
          for (const f of files) {
            try { size += statSync(join(path, f)).size; } catch { /* ok */ }
          }
          return {
            id: e.name,
            createdAt: meta.createdAt || statSync(path).mtime.toISOString(),
            reason: meta.reason || 'manual',
            files, size,
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch { return []; }
  }
  create(reason = 'manual', now = new Date()) {
    const id = `backup-${stamp(now)}-${randomBytes(3).toString('hex')}`;
    const path = join(this.dir, id);
    mkdirSync(path, { recursive: true });
    const files = [];
    for (const file of DATA_FILES) {
      const source = join(this.dataDir, file);
      if (!existsSync(source)) continue;
      // Solo JSON válido entra al backup: restaurar basura no ayuda.
      try { JSON.parse(readFileSync(source, 'utf8')); } catch { continue; }
      copyFileSync(source, join(path, file));
      if (['obs.json', 'connections.json', 'pc-access.json'].includes(file)) {
        try { chmodSync(join(path, file), 0o600); } catch { /* Windows */ }
      }
      files.push(file);
    }
    const meta = { id, createdAt: now.toISOString(), reason: String(reason).slice(0, 80), files };
    writeJsonAtomic(join(path, 'backup.json'), meta, { mode: 0o600 });
    this.prune();
    this.log?.info('Backup local creado', { id, reason: meta.reason, files: files.length });
    return meta;
  }
  prune() {
    for (const old of this.list().slice(this.keep)) {
      try { rmSync(join(this.dir, old.id), { recursive: true, force: true }); }
      catch { /* próximo intento */ }
    }
  }
  latest() { return this.list()[0] || null; }
  ensureFresh(maxAgeMs = 24 * 3600_000, now = new Date()) {
    const latest = this.latest();
    if (latest && now - Date.parse(latest.createdAt) < maxAgeMs) return latest;
    return this.create('automático diario', now);
  }
  restore(id) {
    if (!/^backup-[a-zA-Z0-9_-]+$/.test(String(id || ''))) {
      return { ok: false, error: 'Backup desconocido.' };
    }
    const path = join(this.dir, id);
    if (!existsSync(path)) return { ok: false, error: 'Backup desconocido.' };
    const restored = [];
    for (const file of DATA_FILES) {
      const source = join(path, file);
      if (!existsSync(source)) continue;
      let parsed;
      try { parsed = JSON.parse(readFileSync(source, 'utf8')); }
      catch { return { ok: false, error: `El backup trae ${file} corrupto; no se restauró nada.` }; }
      writeJsonAtomic(join(this.dataDir, file), parsed,
        ['obs.json', 'connections.json', 'pc-access.json'].includes(file) ? { mode: 0o600 } : {});
      restored.push(file);
    }
    if (!restored.length) return { ok: false, error: 'Ese backup no trae datos.' };
    this.log?.warn('Backup local restaurado', { id, files: restored.length });
    return { ok: true, id, restored };
  }
}

// Antes de abrir los stores: si un JSON quedó corrupto (corte de luz a
// mitad de escritura en versiones viejas), se aparta y se restaura del
// backup más nuevo que lo traiga; si no hay, se aparta y el store crea
// uno limpio. Nunca se pierde el archivo corrupto: queda .corrupt-*.
export function recoverCorruptDataFiles(dataDir, { log = null } = {}) {
  const recovered = [];
  const backups = new BackupStore(dataDir, { log });
  const ordered = backups.list();
  for (const file of DATA_FILES) {
    const path = join(dataDir, file);
    if (!existsSync(path)) continue;
    try {
      JSON.parse(readFileSync(path, 'utf8'));
      continue;
    } catch { /* corrupto: recuperar abajo */ }
    const aside = `${path}.corrupt-${stamp()}`;
    try { renameSync(path, aside); } catch { continue; }
    let from = null;
    for (const backup of ordered) {
      const candidate = join(backups.dir, backup.id, file);
      if (!existsSync(candidate)) continue;
      try {
        const parsed = JSON.parse(readFileSync(candidate, 'utf8'));
        writeJsonAtomic(path, parsed, ['obs.json', 'connections.json', 'pc-access.json'].includes(file) ? { mode: 0o600 } : {});
        from = backup.id;
        break;
      } catch { /* probar backup anterior */ }
    }
    recovered.push({ file, aside: basename(aside), restoredFrom: from });
    log?.error('Archivo de datos corrupto recuperado', { file, restoredFrom: from });
  }
  return recovered;
}

export function installProcessGuards(log, proc = process) {
  const onUncaught = (err) => {
    log?.error('Error inesperado del agente (sigue en marcha)', {
      error: err?.message || String(err),
    });
    console.error('Deck KNJ: error inesperado, el agente sigue en marcha:', redactSecrets(err?.message || err));
  };
  const onRejection = (err) => {
    log?.error('Promesa rechazada sin manejar (el agente sigue en marcha)', {
      error: err?.message || String(err),
    });
    console.error('Deck KNJ: promesa rechazada, el agente sigue en marcha:', redactSecrets(err?.message || err));
  };
  proc.on('uncaughtException', onUncaught);
  proc.on('unhandledRejection', onRejection);
  return () => {
    proc.off?.('uncaughtException', onUncaught);
    proc.off?.('unhandledRejection', onRejection);
  };
}

// Escuchar sin morir si el puerto está ocupado: en local prueba los
// siguientes y avisa cuál quedó; en público el puerto lo manda el proxy
// y fallar claro es lo correcto.
export function listenWithFallback(server, { port, host, publicMode = false,
  attempts = 10, log = null } = {}) {
  return new Promise((resolve, reject) => {
    let current = port;
    let tried = 0;
    const onError = (err) => {
      if (err?.code === 'EADDRINUSE' && !publicMode && tried < attempts) {
        const busy = current;
        current += 1;
        tried += 1;
        log?.warn('Puerto ocupado, probando el siguiente', { busy, next: current });
        console.error(`Deck KNJ: el puerto ${busy} está ocupado (¿otro Deck KNJ abierto?); probando ${current}.`);
        server.listen(current, host);
        return;
      }
      cleanup();
      const friendly = err?.code === 'EADDRINUSE'
        ? new Error(`El puerto ${current} está ocupado. Cerrá el otro programa o cambiá PORT (ej. PORT=${current + 1}).`)
        : err;
      reject(friendly);
    };
    const onListening = () => {
      cleanup();
      resolve({ port: current, changed: current !== port });
    };
    const cleanup = () => {
      server.off('error', onError);
      server.off('listening', onListening);
    };
    server.on('error', onError);
    server.on('listening', onListening);
    server.listen(current, host);
  });
}

export function check(id, label, status, detail, fix = null) {
  return { id, label, status, detail, ...(fix ? { fix } : {}) };
}

export function summarizeChecks(checks) {
  const counts = { ok: 0, warn: 0, error: 0, info: 0 };
  for (const c of checks) counts[c.status] = (counts[c.status] || 0) + 1;
  return {
    ...counts,
    overall: counts.error ? 'error' : counts.warn ? 'warn' : 'ok',
  };
}
