import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { connect as netConnect } from 'node:net';
import { connect as tlsConnect } from 'node:tls';

// OBS vía obs-websocket v5 (v0.10.0). Cliente WebSocket mínimo propio
// (RFC 6455, frames de texto) sin dependencias: handshake, auth con
// SHA-256 (salt/challenge), pedidos Request/Response. La contraseña
// vive solo en el agente (DECK_OBS_PASSWORD o config local), nunca
// viaja al panel ni se loguea.

export const OBS_DEFAULT_HOST = '127.0.0.1';
export const OBS_DEFAULT_PORT = 4455;
export const OBS_NOT_CONFIGURED = 'Sin OBS configurado. Configuralo en el editor → OBS (host, puerto y contraseña de obs-websocket).';

const HOST_RE = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/;
const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6_RE = /^[0-9a-fA-F:]+$/;

function validHost(host) {
  if (!host || host.length > 253 || /[\s/@\\]/.test(host)) return false;
  if (IPV4_RE.test(host)) return host.split('.').every((n) => Number(n) <= 255);
  if (host.includes(':')) return IPV6_RE.test(host) && host.split(':').length >= 3;
  return HOST_RE.test(host);
}

// Normaliza lo que carga el dueño en el editor. Acepta host/IP suelto o
// una URL ws(s):// pegada. password: undefined = conservar la guardada,
// '' = borrarla, string = reemplazarla. Nunca devuelve la clave en errores.
export function normalizeObsSettings(input = {}, { existingPassword = null } = {}) {
  const errors = [];
  let host = String(input.host ?? OBS_DEFAULT_HOST).trim();
  let port = input.port === undefined || input.port === null || input.port === ''
    ? OBS_DEFAULT_PORT : Number(input.port);
  let tls = Boolean(input.tls);
  if (/^wss?:\/\//i.test(host)) {
    try {
      const url = new URL(host);
      if (url.username || url.password) errors.push('El host no debe incluir usuario ni contraseña.');
      host = url.hostname;
      if (url.port) port = Number(url.port);
      tls = url.protocol === 'wss:';
    } catch { errors.push('Host de OBS inválido.'); }
  }
  host = host.replace(/^\[(.*)\]$/, '$1').replace(/\.$/, '');
  // host:puerto pegado en un solo campo (no IPv6).
  const hostPort = host.match(/^([^:]+):(\d{1,5})$/);
  if (hostPort && !IPV6_RE.test(host)) { host = hostPort[1]; port = Number(hostPort[2]); }
  if (!validHost(host)) errors.push('Host/IP de OBS inválido: usá una IP o nombre de equipo, sin espacios ni rutas.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('Puerto de OBS inválido: debe ser un entero entre 1 y 65535.');
  }
  let password = existingPassword || null;
  if (input.password !== undefined && input.password !== null) {
    if (typeof input.password !== 'string' || input.password.length > 512) {
      errors.push('Contraseña de OBS inválida.');
    } else password = input.password || null;
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, settings: { host, port, tls, password } };
}

export function obsConfigFromSettings(settings, source = 'panel') {
  if (!settings) return null;
  const hostForUrl = settings.host.includes(':') ? `[${settings.host}]` : settings.host;
  const url = `${settings.tls ? 'wss' : 'ws'}://${hostForUrl}:${settings.port}`;
  return {
    url, host: `${hostForUrl}:${settings.port}`, hostname: settings.host,
    port: settings.port, tls: Boolean(settings.tls),
    password: settings.password || null, source,
  };
}

function configFromUrl(raw, password, source) {
  let url;
  try { url = new URL(String(raw)); } catch { return null; }
  if (!['ws:', 'wss:'].includes(url.protocol) || !validHost(url.hostname)) return null;
  const port = Number(url.port) || (url.protocol === 'wss:' ? 443 : 80);
  return obsConfigFromSettings({
    host: url.hostname, port, tls: url.protocol === 'wss:', password: password || null,
  }, source);
}

// Prioridad: config guardada desde el panel > variables de entorno >
// config.json legacy. El entorno sigue como respaldo (Coolify/scripts).
export function loadObsConfig(env = {}, configObs = null, savedSettings = null) {
  if (savedSettings) {
    const saved = normalizeObsSettings(savedSettings, {
      existingPassword: savedSettings.password || null,
    });
    if (saved.ok) return obsConfigFromSettings(saved.settings, 'panel');
  }
  if (env.DECK_OBS_URL) {
    return configFromUrl(env.DECK_OBS_URL, env.DECK_OBS_PASSWORD || null, 'entorno');
  }
  if (configObs?.url) {
    const password = env.DECK_OBS_PASSWORD
      || (configObs.passwordEnv ? env[configObs.passwordEnv] : null)
      || configObs.password || null;
    return configFromUrl(configObs.url, password, 'config');
  }
  return null;
}
export const OBS_ENV_VARS = [
  ['DECK_OBS_URL', 'Respaldo opcional: URL de obs-websocket v5, ej. ws://192.168.1.10:4455. Normalmente se configura en el editor → OBS.'],
  ['DECK_OBS_PASSWORD', 'Respaldo opcional: contraseña de obs-websocket. Solo en el agente, nunca va al panel.'],
];

// Config guardada desde el editor: archivo propio en el data dir con
// permisos 0600 (la contraseña vive solo ahí y en memoria del agente).
export class ObsConfigStore {
  constructor(dataDir) {
    this.path = join(dataDir, 'obs.json');
    this.settings = null;
    if (existsSync(this.path)) {
      try {
        const raw = JSON.parse(readFileSync(this.path, 'utf8'));
        const normalized = normalizeObsSettings(raw, {
          existingPassword: raw.password || null,
        });
        if (normalized.ok) this.settings = normalized.settings;
      } catch { this.settings = null; }
    }
  }
  save(settings) {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
    try { chmodSync(this.path, 0o600); } catch { /* Windows: ACL del usuario */ }
    this.settings = { ...settings };
    return this.settings;
  }
  reload() {
    this.settings = null;
    if (existsSync(this.path)) {
      try {
        const raw = JSON.parse(readFileSync(this.path, 'utf8'));
        const normalized = normalizeObsSettings(raw, {
          existingPassword: raw.password || null,
        });
        if (normalized.ok) this.settings = normalized.settings;
      } catch { this.settings = null; }
    }
    return this.settings;
  }
  clear() {
    this.settings = null;
    try { rmSync(this.path, { force: true }); } catch { /* ya no estaba */ }
  }
}

// --- Frames WebSocket (exportados para el mock de tests) ---
export function encodeFrame(text, { mask = true } = {}) {
  const payload = Buffer.from(String(text), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) header = Buffer.from([0x81, (mask ? 0x80 : 0) | len]);
  else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81; header[1] = (mask ? 0x80 : 0) | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81; header[1] = (mask ? 0x80 : 0) | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  if (!mask) return Buffer.concat([header, payload]);
  const key = randomBytes(4);
  const masked = Buffer.from(payload);
  for (let i = 0; i < masked.length; i++) masked[i] ^= key[i % 4];
  return Buffer.concat([header, key, masked]);
}

// Parser incremental: devuelve mensajes de texto completos.
export class FrameParser {
  constructor() { this.buf = Buffer.alloc(0); this.fragments = []; }
  push(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    const out = [];
    for (;;) {
      if (this.buf.length < 2) break;
      const fin = (this.buf[0] & 0x80) !== 0;
      const opcode = this.buf[0] & 0x0f;
      const masked = (this.buf[1] & 0x80) !== 0;
      let len = this.buf[1] & 0x7f;
      let off = 2;
      if (len === 126) {
        if (this.buf.length < off + 2) break;
        len = this.buf.readUInt16BE(off); off += 2;
      } else if (len === 127) {
        if (this.buf.length < off + 8) break;
        len = Number(this.buf.readBigUInt64BE(off)); off += 8;
      }
      let maskKey = null;
      if (masked) {
        if (this.buf.length < off + 4) break;
        maskKey = this.buf.subarray(off, off + 4); off += 4;
      }
      if (this.buf.length < off + len) break;
      let payload = Buffer.from(this.buf.subarray(off, off + len));
      this.buf = this.buf.subarray(off + len);
      if (maskKey) for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i % 4];
      if (opcode === 0x8) { out.push({ type: 'close' }); continue; }
      if (opcode === 0x9) { out.push({ type: 'ping', payload }); continue; }
      if (opcode === 0xa) continue;
      this.fragments.push(payload);
      if (fin) {
        out.push({ type: 'text', text: Buffer.concat(this.fragments).toString('utf8') });
        this.fragments = [];
      }
    }
    return out;
  }
}

const b64sha256 = (s) => createHash('sha256').update(String(s)).digest('base64');
// Auth obs-websocket v5: secret = b64(sha256(password+salt));
// authentication = b64(sha256(secret+challenge)).
export function obsAuth(password, salt, challenge) {
  return b64sha256(b64sha256(String(password) + salt) + challenge);
}

let reqSeq = 0;
const CONNECTION_CODES = new Set(['conexion', 'cerrada', 'handshake', 'timeout-conexion', 'sin-clave', 'config-cambiada']);
const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

// Cliente OBS con UNA conexión persistente (v0.15.1): antes cada
// operación/widget abría un socket obs-websocket nuevo y los ticks
// multiplicaban puertos efímeros («se queda conectando varios
// puertos»). Ahora se conecta e identifica una vez, los requests se
// multiplexan por requestId sobre el mismo socket, state()/probe()
// concurrentes se coalescen con caché corta, y solo se reconecta
// (con backoff) si la conexión se cae o cambia la configuración.
export class ObsClient {
  constructor(config, { timeoutMs = 6000, cacheMs = 2000,
    reconnectBaseMs = 500, reconnectMaxMs = 30000 } = {}) {
    this.config = config;
    this.timeoutMs = timeoutMs;
    this.cacheMs = cacheMs;
    this.reconnectBaseMs = reconnectBaseMs;
    this.reconnectMaxMs = reconnectMaxMs;
    this.lastError = null;
    this.connected = false;
    this.currentScene = null;
    this.checkedAt = null;
    this.socket = null;
    this.parser = null;
    this.pending = new Map();
    this.connectPromise = null;
    this.generation = 0;
    this.backoffMs = reconnectBaseMs;
    this.retryAt = 0;
    this.statePromise = null;
    this.stateCache = null;
    this.probePromise = null;
    this.probeCache = null;
  }
  get configured() { return Boolean(this.config?.url); }
  // Cambiar config cierra limpio el socket anterior; la próxima
  // operación abre una sola conexión nueva con la config nueva.
  setConfig(config) {
    this.generation += 1;
    this.closeSocket(new Error('La configuración de OBS cambió.'));
    this.config = config;
    this.connected = false;
    this.currentScene = null;
    this.lastError = null;
    this.checkedAt = null;
    this.backoffMs = this.reconnectBaseMs;
    this.retryAt = 0;
    this.statePromise = null;
    this.stateCache = null;
    this.probePromise = null;
    this.probeCache = null;
  }
  close() {
    this.generation += 1;
    this.closeSocket(new Error('Cliente OBS cerrado.'));
    this.connected = false;
  }
  status() {
    if (!this.config) {
      return { configured: false, connected: false, source: null,
        host: OBS_DEFAULT_HOST, hostname: OBS_DEFAULT_HOST,
        port: OBS_DEFAULT_PORT, tls: false, hasPassword: false,
        currentScene: null, lastError: null, error: OBS_NOT_CONFIGURED };
    }
    return { configured: true, connected: this.connected,
      source: this.config.source || 'panel', host: this.config.hostname,
      hostname: this.config.hostname, port: this.config.port,
      tls: Boolean(this.config.tls),
      hasPassword: Boolean(this.config.password),
      currentScene: this.currentScene, lastError: this.lastError,
      checkedAt: this.checkedAt,
      ...(this.lastError && !this.connected ? { error: this.lastError } : {}) };
  }

  closeSocket(err) {
    const socket = this.socket;
    this.socket = null;
    this.parser = null;
    this.connectPromise = null;
    const pending = [...this.pending.values()];
    this.pending.clear();
    for (const p of pending) { clearTimeout(p.timer); p.reject(err); }
    if (socket && !socket.destroyed) {
      try {
        const frame = encodeFrame('');
        frame[0] = 0x88; // close
        socket.write(frame);
        socket.end(() => socket.destroy());
      } catch { /* ya estaba caído */ }
      // No esperar el cierre del otro lado para soltar el puerto.
      const t = setTimeout(() => socket.destroy(), 250);
      t.unref?.();
    }
  }

  // La conexión se cayó: rechazar pendientes, invalidar caché y
  // programar el próximo intento con backoff (sin abrir sockets en
  // loop: hasta retryAt se devuelve el error cacheado).
  dropConnection(err, socket) {
    if (socket && this.socket !== socket) return;
    const wasConnected = this.connected || Boolean(this.socket);
    this.socket = null;
    this.parser = null;
    this.connectPromise = null;
    this.connected = false;
    this.stateCache = null;
    this.probeCache = null;
    const pending = [...this.pending.values()];
    this.pending.clear();
    for (const p of pending) { clearTimeout(p.timer); p.reject(err); }
    if (wasConnected) {
      this.lastError = err.message;
      this.checkedAt = new Date().toISOString();
      this.retryAt = Date.now() + this.backoffMs;
      this.backoffMs = Math.min(this.backoffMs * 2, this.reconnectMaxMs);
    }
    if (socket && !socket.destroyed) socket.destroy();
  }

  ensureConnected() {
    if (!this.configured) {
      const e = new Error(this.status().error); e.code = 'sin-configurar';
      return Promise.reject(e);
    }
    if (this.socket && this.connected) return Promise.resolve();
    if (this.connectPromise) return this.connectPromise;
    if (Date.now() < this.retryAt) {
      const e = new Error(this.lastError || 'OBS no respondió. Reintentando en unos segundos.');
      e.code = 'conexion';
      return Promise.reject(e);
    }
    const generation = this.generation;
    this.connectPromise = this.openSocket(generation).then(() => {
      if (generation === this.generation) this.connectPromise = null;
    }, (err) => {
      if (generation === this.generation) this.connectPromise = null;
      throw err;
    });
    return this.connectPromise;
  }

  openSocket(generation) {
    const config = this.config;
    const url = new URL(config.url);
    const secure = url.protocol === 'wss:';
    const port = Number(url.port) || (secure ? 443 : 80);
    const host = url.hostname;
    return new Promise((resolve, reject) => {
      const socket = secure
        ? tlsConnect({ host, port, servername: host })
        : netConnect({ host, port });
      // Ref mientras conecta/hay pedidos en vuelo; idle se unref-ea
      // para no retener el proceso (el agente vive por su HTTP).
      this.socket = socket;
      this.parser = new FrameParser();
      let handshakeDone = false;
      let settled = false;
      let headBuf = Buffer.alloc(0);
      const timer = setTimeout(() => {
        const e = new Error('OBS no respondió a tiempo al conectar.');
        e.code = 'timeout-conexion';
        this.dropConnection(e, socket);
        if (!settled) { settled = true; reject(e); }
      }, this.timeoutMs);
      timer.unref?.();
      const fail = (err) => {
        clearTimeout(timer);
        this.dropConnection(err, socket);
        if (!settled) { settled = true; reject(err); }
      };
      socket.on('error', (err) => {
        const e = new Error(`No se pudo conectar a OBS (${err.code || err.message}).`);
        e.code = 'conexion';
        fail(e);
      });
      socket.on('close', () => {
        const e = new Error('OBS cerró la conexión.'); e.code = 'cerrada';
        fail(e);
      });
      socket.on('connect', () => {
        const key = randomBytes(16).toString('base64');
        socket.write([
          `GET ${url.pathname || '/'} HTTP/1.1`,
          `Host: ${url.host}`,
          'Upgrade: websocket', 'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`, 'Sec-WebSocket-Version: 13',
          'Sec-WebSocket-Protocol: obswebsocket.json', '', '',
        ].join('\r\n'));
      });
      socket.on('data', (chunk) => {
        if (generation !== this.generation || this.socket !== socket) return;
        if (!handshakeDone) {
          headBuf = Buffer.concat([headBuf, chunk]);
          const idx = headBuf.indexOf('\r\n\r\n');
          if (idx === -1) return;
          const head = headBuf.subarray(0, idx).toString('utf8');
          if (!/^HTTP\/1\.1 101/.test(head)) {
            const e = new Error('OBS rechazó el handshake WebSocket.');
            e.code = 'handshake'; fail(e); return;
          }
          handshakeDone = true;
          chunk = headBuf.subarray(idx + 4);
          headBuf = Buffer.alloc(0);
          if (!chunk.length) return;
        }
        for (const msg of this.parser.push(chunk)) {
          if (msg.type === 'ping') {
            const pong = encodeFrame('');
            pong[0] = 0x8a;
            try { socket.write(pong); } catch { /* se cae solo */ }
            continue;
          }
          if (msg.type === 'close') {
            const e = new Error('OBS cerró la conexión.'); e.code = 'cerrada';
            fail(e); return;
          }
          if (msg.type !== 'text') continue;
          let parsed;
          try { parsed = JSON.parse(msg.text); } catch { continue; }
          const { op, d } = parsed;
          if (op === 0) { // Hello
            const identify = { rpcVersion: 1 };
            if (d?.authentication) {
              if (!config.password) {
                const e = new Error('OBS pide contraseña: cargala en el editor → OBS.');
                e.code = 'sin-clave'; fail(e); return;
              }
              identify.authentication = obsAuth(
                config.password, d.authentication.salt, d.authentication.challenge);
            }
            socket.write(encodeFrame(JSON.stringify({ op: 1, d: identify })));
          } else if (op === 2) { // Identified: conexión lista y reutilizable
            clearTimeout(timer);
            this.connected = true;
            this.lastError = null;
            this.backoffMs = this.reconnectBaseMs;
            this.retryAt = 0;
            this.checkedAt = new Date().toISOString();
            if (!this.pending.size) socket.unref?.();
            if (!settled) { settled = true; resolve(); }
          } else if (op === 5) { // Eventos: escena actual sin pedir estado
            if (d?.eventType === 'CurrentProgramSceneChanged') {
              this.currentScene = d.eventData?.sceneName || this.currentScene;
              this.stateCache = null;
              this.probeCache = null;
            }
          } else if (op === 7) { // RequestResponse multiplexado
            const p = this.pending.get(d?.requestId);
            if (!p) continue;
            this.pending.delete(d.requestId);
            if (!this.pending.size && this.connected) socket.unref?.();
            clearTimeout(p.timer);
            if (d.requestStatus?.result) p.resolve(d.responseData || {});
            else {
              const e = new Error(d.requestStatus?.comment
                || `OBS rechazó el pedido (código ${d.requestStatus?.code}).`);
              e.code = d.requestStatus?.code || 'obs';
              p.reject(e);
            }
          }
        }
      });
    });
  }

  // Un request sobre la conexión persistente. Timeout por request:
  // rechaza solo ese pedido, no mata el socket.
  async request(requestType, requestData = {}) {
    await this.ensureConnected();
    const socket = this.socket;
    if (!socket || socket.destroyed) {
      const e = new Error('OBS cerró la conexión.'); e.code = 'cerrada';
      throw e;
    }
    socket.ref?.();
    return new Promise((resolve, reject) => {
      const requestId = `deck-${++reqSeq}`;
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        if (!this.pending.size && this.connected) socket.unref?.();
        const e = new Error(`OBS no respondió a ${requestType} a tiempo.`);
        e.code = 'timeout';
        reject(e);
      }, this.timeoutMs);
      timer.unref?.();
      this.pending.set(requestId, { resolve, reject, timer });
      try {
        socket.write(encodeFrame(JSON.stringify(
          { op: 6, d: { requestType, requestId, requestData } })));
      } catch (err) {
        this.pending.delete(requestId);
        clearTimeout(timer);
        const e = new Error(`No se pudo enviar el pedido a OBS (${err.code || err.message}).`);
        e.code = 'conexion';
        this.dropConnection(e, socket);
        reject(e);
      }
    });
  }

  async guard(fn) {
    try {
      const value = await fn();
      if (this.socket) this.connected = true;
      this.checkedAt = new Date().toISOString();
      if (value?.currentScene !== undefined) this.currentScene = value.currentScene;
      return { ok: true, ...value };
    } catch (e) {
      this.checkedAt = new Date().toISOString();
      if (CONNECTION_CODES.has(e.code) || !this.socket) {
        this.connected = false;
        this.lastError = e.message;
      }
      return { ok: false, code: e.code || 'error', error: e.message,
        configured: this.configured, connected: this.connected };
    }
  }

  sameConfig(config) {
    return config === this.config || Boolean(config && this.config
      && config.url === this.config.url
      && (config.password || null) === (this.config.password || null));
  }

  // Prueba de conexión. Con la config vigente reusa la conexión
  // persistente (coalescida + caché corta); con otra config abre un
  // cliente temporal y lo cierra al terminar (sin guardar nada).
  async probe(config = this.config) {
    if (!this.sameConfig(config)) {
      const tmp = new ObsClient(config, { timeoutMs: this.timeoutMs, cacheMs: this.cacheMs });
      try { return await tmp.probe(); } finally { tmp.close(); }
    }
    if (this.probePromise) return clone(await this.probePromise);
    if (this.probeCache && Date.now() - this.probeCache.at < this.cacheMs) {
      return clone(this.probeCache.value);
    }
    this.probePromise = this.guard(async () => {
      const [version, sceneList] = await Promise.all([
        this.request('GetVersion').catch(() => ({})),
        this.request('GetSceneList'),
      ]);
      return {
        configured: true, connected: true,
        host: this.config.hostname, port: this.config.port,
        tls: Boolean(this.config.tls), source: this.config.source || 'panel',
        hasPassword: Boolean(this.config.password),
        obsVersion: version.obsVersion || null,
        obsWebSocketVersion: version.obsWebSocketVersion || null,
        currentScene: sceneList.currentProgramSceneName || null,
        scenes: (sceneList.scenes || []).map((s) => s.sceneName).filter(Boolean),
      };
    }).then((result) => {
      const value = result.ok ? result : { ...result, connected: false };
      this.connected = Boolean(result.ok) && Boolean(this.socket);
      this.currentScene = result.currentScene || this.currentScene;
      this.checkedAt = new Date().toISOString();
      if (result.ok) this.probeCache = { at: Date.now(), value };
      return value;
    }).finally(() => { this.probePromise = null; });
    return clone(await this.probePromise);
  }

  // Estado completo para los widgets, coalescido: los ticks de varios
  // widgets comparten una sola lectura y la caché corta (~2 s).
  async state() {
    if (!this.configured) return { ok: false, configured: false, error: this.status().error };
    if (this.statePromise) return clone(await this.statePromise);
    if (this.stateCache && Date.now() - this.stateCache.at < this.cacheMs) {
      return clone(this.stateCache.value);
    }
    this.statePromise = this.guard(async () => {
      const [sceneList, record, stream, inputs, transitionList, obsStats] = await Promise.all([
        this.request('GetSceneList'),
        this.request('GetRecordStatus').catch(() => ({})),
        this.request('GetStreamStatus').catch(() => ({})),
        this.request('GetInputList').catch(() => ({ inputs: [] })),
        this.request('GetSceneTransitionList').catch(() => ({})),
        this.request('GetStats').catch(() => null),
      ]);
      const mics = [];
      const sources = [];
      for (const input of (inputs.inputs || []).slice(0, 24)) {
        const kind = String(input.inputKind || '');
        const mute = await this.request('GetInputMute', { inputName: input.inputName })
          .catch(() => null);
        if (!mute) continue;
        const source = { name: input.inputName, kind, muted: Boolean(mute.inputMuted) };
        sources.push(source);
        if (/mic|audio_capture|wasapi_input|coreaudio_input|pulse_input|alsa_input/i.test(kind)) {
          mics.push({ name: source.name, muted: source.muted });
        }
      }
      return {
        configured: true, connected: true, host: this.config.hostname, port: this.config.port, tls: Boolean(this.config.tls), source: this.config.source || 'panel',
        currentScene: sceneList.currentProgramSceneName || null,
        scenes: (sceneList.scenes || []).map((s) => s.sceneName).filter(Boolean),
        recording: Boolean(record.outputActive),
        recordPaused: Boolean(record.outputPaused),
        recordTimecode: record.outputTimecode || null,
        streaming: Boolean(stream.outputActive),
        streamTimecode: stream.outputTimecode || null,
        mics,
        sources,
        transitions: (transitionList.transitions || [])
          .map((tr) => tr.transitionName).filter(Boolean),
        currentTransition: transitionList.currentSceneTransitionName || null,
        stats: obsStats ? {
          cpuUsage: obsStats.cpuUsage ?? null,
          memoryUsage: obsStats.memoryUsage ?? null,
          activeFps: obsStats.activeFps ?? null,
          averageFrameRenderTime: obsStats.averageFrameRenderTime ?? null,
          renderSkippedFrames: obsStats.renderSkippedFrames ?? null,
          outputSkippedFrames: obsStats.outputSkippedFrames ?? null,
        } : null,
      };
    }).then((value) => {
      if (value.ok) this.stateCache = { at: Date.now(), value };
      return value;
    }).finally(() => { this.statePromise = null; });
    return clone(await this.statePromise);
  }

  // Acciones cerradas del panel sobre la misma conexión.
  async action(body = {}) {
    if (!this.configured) return { ok: false, configured: false, error: this.status().error };
    const kind = String(body.action || '');
    const allowed = ['scene', 'record-toggle', 'stream-toggle', 'mute-toggle',
      'transition', 'transition-trigger'];
    if (!allowed.includes(kind)) {
      return { ok: false, error: `Acción OBS no permitida: ${kind || '(vacía)'}` };
    }
    const result = await this.guard(async () => {
      if (kind === 'scene') {
        const sceneName = String(body.scene || '').slice(0, 200);
        if (!sceneName) throw new Error('Falta el nombre de la escena.');
        await this.request('SetCurrentProgramScene', { sceneName });
        this.currentScene = sceneName;
        return { label: `Escena «${sceneName}» en programa.`, currentScene: sceneName };
      }
      if (kind === 'record-toggle') {
        const r = await this.request('ToggleRecord');
        return { label: r.outputActive ? 'Grabando.' : 'Grabación detenida.',
          recording: Boolean(r.outputActive) };
      }
      if (kind === 'stream-toggle') {
        const r = await this.request('ToggleStream');
        return { label: r.outputActive ? 'Transmitiendo.' : 'Transmisión detenida.',
          streaming: Boolean(r.outputActive) };
      }
      if (kind === 'transition') {
        const transitionName = String(body.transition || '').slice(0, 200);
        if (!transitionName) throw new Error('Falta el nombre de la transición.');
        await this.request('SetCurrentSceneTransition', { transitionName });
        return { label: `Transición «${transitionName}» activa.`, currentTransition: transitionName };
      }
      if (kind === 'transition-trigger') {
        await this.request('TriggerStudioModeTransition');
        return { label: 'Transición disparada.' };
      }
      const inputName = String(body.input || '').slice(0, 200);
      if (!inputName) throw new Error('Falta el nombre de la fuente.');
      const r = await this.request('ToggleInputMute', { inputName });
      return { label: r.inputMuted ? `«${inputName}» silenciado.` : `«${inputName}» activo.`,
        muted: Boolean(r.inputMuted) };
    });
    if (result.ok) { this.stateCache = null; this.probeCache = null; }
    return result;
  }
}
export const OBS_ENV = OBS_ENV_VARS;
