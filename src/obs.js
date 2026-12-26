import { createHash, randomBytes } from 'node:crypto';
import { connect as netConnect } from 'node:net';
import { connect as tlsConnect } from 'node:tls';

// OBS vía obs-websocket v5 (v0.10.0). Cliente WebSocket mínimo propio
// (RFC 6455, frames de texto) sin dependencias: handshake, auth con
// SHA-256 (salt/challenge), pedidos Request/Response. La contraseña
// vive solo en el agente (DECK_OBS_PASSWORD o config local), nunca
// viaja al panel ni se loguea.

export function loadObsConfig(env = {}, configObs = null) {
  const raw = env.DECK_OBS_URL || configObs?.url || null;
  if (!raw) return null;
  let url;
  try { url = new URL(String(raw)); } catch { return null; }
  if (!['ws:', 'wss:'].includes(url.protocol)) return null;
  return {
    url: url.toString(),
    host: url.host,
    password: env.DECK_OBS_PASSWORD
      || (configObs?.passwordEnv ? env[configObs.passwordEnv] : null)
      || configObs?.password || null,
  };
}
export const OBS_ENV_VARS = [
  ['DECK_OBS_URL', 'URL de obs-websocket v5, ej. ws://192.168.1.10:4455 (OBS → Herramientas → Ajustes de obs-websocket).'],
  ['DECK_OBS_PASSWORD', 'Contraseña de obs-websocket. Solo en el agente, nunca va al panel.'],
];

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

export class ObsClient {
  constructor(config, { timeoutMs = 6000 } = {}) {
    this.config = config;
    this.timeoutMs = timeoutMs;
    this.lastError = null;
  }
  get configured() { return Boolean(this.config?.url); }
  status() {
    if (!this.config) {
      return { configured: false,
        error: 'Sin OBS configurado. Cargá DECK_OBS_URL (y DECK_OBS_PASSWORD si tiene clave) en el agente y activá obs-websocket en OBS.' };
    }
    return { configured: true, host: this.config.host,
      hasPassword: Boolean(this.config.password), lastError: this.lastError };
  }

  // Abre conexión, identifica (op 1), corre fn(request) y cierra.
  // request(type, data) -> responseData o tira {code,error}.
  async session(fn) {
    if (!this.configured) {
      const e = new Error(this.status().error); e.code = 'sin-configurar'; throw e;
    }
    const url = new URL(this.config.url);
    const secure = url.protocol === 'wss:';
    const port = Number(url.port) || (secure ? 443 : 80);
    const host = url.hostname;
    const socket = secure
      ? tlsConnect({ host, port, servername: host })
      : netConnect({ host, port });
    const parser = new FrameParser();
    const pending = new Map();
    let identified = null;
    let handshakeDone = false;
    let headBuf = Buffer.alloc(0);
    const failAll = (err) => {
      for (const p of pending.values()) p.reject(err);
      pending.clear();

    };
    const sendJson = (obj) => socket.write(encodeFrame(JSON.stringify(obj)));
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const e = new Error('OBS no respondió a tiempo.'); e.code = 'timeout';
        socket.destroy(); reject(e);
      }, this.timeoutMs);
      const done = (fn2, v) => { clearTimeout(timer); socket.destroy(); fn2(v); };
      socket.on('error', (err) => {
        const e = new Error(`No se pudo conectar a OBS (${err.code || err.message}).`);
        e.code = 'conexion'; failAll(e); done(reject, e);
      });
      socket.on('close', () => {
        const e = new Error('OBS cerró la conexión.'); e.code = 'cerrada';
        failAll(e);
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
      identified = { resolve: () => {} };
      const request = (requestType, requestData = {}) => new Promise((res, rej) => {
        const requestId = `deck-${++reqSeq}`;
        pending.set(requestId, { resolve: res, reject: rej });
        sendJson({ op: 6, d: { requestType, requestId, requestData } });
      });
      socket.on('data', (chunk) => {
        if (!handshakeDone) {
          headBuf = Buffer.concat([headBuf, chunk]);
          const idx = headBuf.indexOf('\r\n\r\n');
          if (idx === -1) return;
          const head = headBuf.subarray(0, idx).toString('utf8');
          if (!/^HTTP\/1\.1 101/.test(head)) {
            const e = new Error('OBS rechazó el handshake WebSocket.');
            e.code = 'handshake'; done(reject, e); return;
          }
          handshakeDone = true;
          chunk = headBuf.subarray(idx + 4);
          headBuf = Buffer.alloc(0);
          if (!chunk.length) return;
        }
        for (const msg of parser.push(chunk)) {
          if (msg.type === 'ping') {
            const pong = encodeFrame('');
            pong[0] = 0x8a; socket.write(pong); continue;
          }
          if (msg.type !== 'text') continue;
          let parsed;
          try { parsed = JSON.parse(msg.text); } catch { continue; }
          const { op, d } = parsed;
          if (op === 0) { // Hello
            const identify = { rpcVersion: 1 };
            if (d?.authentication) {
              if (!this.config.password) {
                const e = new Error('OBS pide contraseña: cargá DECK_OBS_PASSWORD en el agente.');
                e.code = 'sin-clave'; done(reject, e); return;
              }
              identify.authentication = obsAuth(
                this.config.password,
                d.authentication.salt, d.authentication.challenge);
            }
            sendJson({ op: 1, d: identify });
          } else if (op === 2) { // Identified
            identified.resolve();
            Promise.resolve(fn(request)).then(
              (v) => done(resolve, v), (e) => done(reject, e));
          } else if (op === 7) { // RequestResponse
            const p = pending.get(d?.requestId);
            if (!p) continue;
            pending.delete(d.requestId);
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
    this.lastError = null;
    return result;
  }

  async guard(fn) {
    try { return { ok: true, ...(await fn()) }; }
    catch (e) {
      this.lastError = e.message;
      return { ok: false, code: e.code || 'error', error: e.message,
        configured: this.configured };
    }
  }

  // Estado completo para los widgets: escena actual, lista, grabar/stream/mute.
  async state() {
    if (!this.configured) return { ok: false, configured: false, error: this.status().error };
    return this.guard(() => this.session(async (request) => {
      const [sceneList, record, stream, inputs] = await Promise.all([
        request('GetSceneList'),
        request('GetRecordStatus').catch(() => ({})),
        request('GetStreamStatus').catch(() => ({})),
        request('GetInputList').catch(() => ({ inputs: [] })),
      ]);
      const mics = [];
      for (const input of (inputs.inputs || []).slice(0, 12)) {
        const kind = String(input.inputKind || '');
        if (!/mic|audio_capture|wasapi_input|coreaudio_input|pulse_input|alsa_input/i.test(kind)) continue;
        const mute = await request('GetInputMute', { inputName: input.inputName })
          .catch(() => null);
        if (mute) mics.push({ name: input.inputName, muted: Boolean(mute.inputMuted) });
      }
      return {
        configured: true, host: this.config.host,
        currentScene: sceneList.currentProgramSceneName || null,
        scenes: (sceneList.scenes || []).map((s) => s.sceneName).filter(Boolean),
        recording: Boolean(record.outputActive),
        recordPaused: Boolean(record.outputPaused),
        recordTimecode: record.outputTimecode || null,
        streaming: Boolean(stream.outputActive),
        streamTimecode: stream.outputTimecode || null,
        mics,
      };
    }));
  }

  // Acciones cerradas del panel: escena, grabar, stream, mute.
  async action(body = {}) {
    if (!this.configured) return { ok: false, configured: false, error: this.status().error };
    const kind = String(body.action || '');
    const allowed = ['scene', 'record-toggle', 'stream-toggle', 'mute-toggle'];
    if (!allowed.includes(kind)) {
      return { ok: false, error: `Acción OBS no permitida: ${kind || '(vacía)'}` };
    }
    return this.guard(() => this.session(async (request) => {
      if (kind === 'scene') {
        const sceneName = String(body.scene || '').slice(0, 200);
        if (!sceneName) throw new Error('Falta el nombre de la escena.');
        await request('SetCurrentProgramScene', { sceneName });
        return { label: `Escena «${sceneName}» en programa.` };
      }
      if (kind === 'record-toggle') {
        const r = await request('ToggleRecord');
        return { label: r.outputActive ? 'Grabando.' : 'Grabación detenida.',
          recording: Boolean(r.outputActive) };
      }
      if (kind === 'stream-toggle') {
        const r = await request('ToggleStream');
        return { label: r.outputActive ? 'Transmitiendo.' : 'Transmisión detenida.',
          streaming: Boolean(r.outputActive) };
      }
      const inputName = String(body.input || '').slice(0, 200);
      if (!inputName) throw new Error('Falta el nombre del micrófono.');
      const r = await request('ToggleInputMute', { inputName });
      return { label: r.inputMuted ? `«${inputName}» silenciado.` : `«${inputName}» activo.`,
        muted: Boolean(r.inputMuted) };
    }));
  }
}
export const OBS_ENV = OBS_ENV_VARS;
