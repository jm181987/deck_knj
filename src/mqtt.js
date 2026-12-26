import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';

// Cliente MQTT 3.1.1 mínimo y propio de Deck KNJ (sin dependencias):
// CONNECT/CONNACK, SUBSCRIBE/SUBACK, PUBLISH QoS 0/1 + PUBACK, PINGREQ,
// DISCONNECT, reconexión con backoff y últimos valores por topic.
// Credenciales solo en el agente (entorno o config local del dueño);
// nunca viajan al panel ni se loguean.

export function encodeRemainingLength(n) {
  const bytes = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    bytes.push(b);
  } while (n > 0);
  return Buffer.from(bytes);
}
export function decodeRemainingLength(buf, offset = 0) {
  let multiplier = 1, value = 0, i = offset;
  for (;;) {
    if (i >= buf.length) return null; // incompleto
    const b = buf[i++];
    value += (b & 0x7f) * multiplier;
    if (!(b & 0x80)) break;
    multiplier *= 128;
    if (multiplier > 128 ** 3) throw new Error('MQTT: remaining length inválido');
  }
  return { value, bytes: i - offset };
}
const utf8 = (s) => {
  const b = Buffer.from(String(s), 'utf8');
  const len = Buffer.alloc(2);
  len.writeUInt16BE(b.length);
  return Buffer.concat([len, b]);
};
export function packet(type, flags, body) {
  return Buffer.concat([Buffer.from([(type << 4) | flags]),
    encodeRemainingLength(body.length), body]);
}
// Parser incremental: devuelve paquetes completos {type, flags, body}.
export class MqttParser {
  constructor() { this.buf = Buffer.alloc(0); }
  push(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    const out = [];
    for (;;) {
      if (this.buf.length < 2) break;
      const rl = decodeRemainingLength(this.buf, 1);
      if (!rl) break;
      const total = 1 + rl.bytes + rl.value;
      if (this.buf.length < total) break;
      out.push({
        type: this.buf[0] >> 4, flags: this.buf[0] & 0x0f,
        body: this.buf.subarray(1 + rl.bytes, total),
      });
      this.buf = this.buf.subarray(total);
    }
    return out;
  }
}
export function buildConnect({ clientId, username = null, password = null,
  keepAliveSec = 60, cleanSession = true }) {
  let flags = cleanSession ? 0x02 : 0;
  if (username) flags |= 0x80;
  if (password) flags |= 0x40;
  const variable = Buffer.concat([
    utf8('MQTT'), Buffer.from([4, flags]),
    Buffer.from([(keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff]),
  ]);
  const payload = [utf8(clientId)];
  if (username) payload.push(utf8(username));
  if (password) payload.push(utf8(password));
  return packet(1, 0, Buffer.concat([variable, ...payload]));
}
export function buildSubscribe(packetId, topics) {
  const parts = [Buffer.from([(packetId >> 8) & 0xff, packetId & 0xff])];
  for (const t of topics) {
    parts.push(utf8(typeof t === 'string' ? t : t.topic));
    parts.push(Buffer.from([Math.min(1, Math.max(0, t.qos ?? 0))]));
  }
  return packet(8, 0x02, Buffer.concat(parts));
}
export function buildPublish({ topic, payload = '', qos = 0, retain = false, packetId = 1 }) {
  const body = [utf8(topic)];
  if (qos > 0) body.push(Buffer.from([(packetId >> 8) & 0xff, packetId & 0xff]));
  body.push(Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8'));
  return packet(3, (qos << 1) | (retain ? 1 : 0), Buffer.concat(body));
}
export const buildPing = () => packet(12, 0, Buffer.alloc(0));
export const buildDisconnect = () => packet(14, 0, Buffer.alloc(0));
export const buildPuback = (packetId) =>
  packet(4, 0, Buffer.from([(packetId >> 8) & 0xff, packetId & 0xff]));

export function parsePublish({ flags, body }) {
  const topicLen = body.readUInt16BE(0);
  const topic = body.subarray(2, 2 + topicLen).toString('utf8');
  const qos = (flags >> 1) & 0x03;
  let offset = 2 + topicLen, packetId = null;
  if (qos > 0) { packetId = body.readUInt16BE(offset); offset += 2; }
  return { topic, qos, retain: Boolean(flags & 1), packetId,
    payload: body.subarray(offset).toString('utf8') };
}
// Coincidencia de topic con comodines + y # (reglas MQTT 3.1.1 §4.7).
export function topicMatches(filter, topic) {
  const f = String(filter).split('/'), t = String(topic).split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;
    if (i >= t.length) return false;
    if (f[i] !== '+' && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

// Config desde entorno/config local:
// DECK_MQTT_URL=mqtt://host:1883 | mqtts://host:8883
// DECK_MQTT_USERNAME / DECK_MQTT_PASSWORD / DECK_MQTT_CLIENT_ID
// DECK_MQTT_TOPICS=topic1,topic2 (suscripciones del dueño)
export function loadMqttConfig(env = {}, configMqtt = null) {
  const raw = env.DECK_MQTT_URL || configMqtt?.url || null;
  if (!raw) return null;
  let url;
  try { url = new URL(String(raw)); } catch { return null; }
  if (!['mqtt:', 'mqtts:'].includes(url.protocol)) return null;
  const topics = String(env.DECK_MQTT_TOPICS || '')
    .split(',').map((t) => t.trim()).filter(Boolean);
  for (const t of configMqtt?.topics || []) if (!topics.includes(t)) topics.push(t);
  return {
    url: url.toString(),
    protocol: url.protocol.replace(':', ''),
    host: url.hostname,
    port: Number(url.port) || (url.protocol === 'mqtts:' ? 8883 : 1883),
    username: env.DECK_MQTT_USERNAME || configMqtt?.username || null,
    password: env.DECK_MQTT_PASSWORD
      || (configMqtt?.passwordEnv ? env[configMqtt.passwordEnv] : null)
      || configMqtt?.password || null,
    clientId: env.DECK_MQTT_CLIENT_ID || configMqtt?.clientId
      || `deck-knj-${randomBytes(4).toString('hex')}`,
    topics: topics.slice(0, 50),
  };
}
export const MQTT_ENV_VARS = [
  ['DECK_MQTT_URL', 'Broker MQTT: mqtt://host:1883 o mqtts://host:8883 (solo en el agente/Coolify).'],
  ['DECK_MQTT_USERNAME', 'Usuario del broker (opcional).'],
  ['DECK_MQTT_PASSWORD', 'Clave del broker (opcional, nunca va al panel).'],
  ['DECK_MQTT_TOPICS', 'Topics a suscribir, separados por coma. Ej. casa/luz/estado,casa/temp'],
  ['DECK_MQTT_CLIENT_ID', 'Client ID (opcional; default deck-knj-<aleatorio>).'],
];

export class MqttClient {
  constructor(config, { onMessage = null, reconnectBaseMs = 2000 } = {}) {
    this.config = config; // null = sin configurar (estado honesto)
    this.onMessage = onMessage;
    this.reconnectBaseMs = reconnectBaseMs;
    this.socket = null;
    this.connected = false;
    this.lastError = null;
    this.lastConnectedAt = null;
    this.values = new Map(); // topic -> {payload, at, retain}
    this.subscriptions = new Set(config?.topics || []);
    this.packetSeq = 1;
    this.pendingPuback = new Map();
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.attempt = 0;
    this.stopped = false;
  }
  status() {
    if (!this.config) {
      return { configured: false, connected: false,
        error: 'Sin broker MQTT configurado en el agente. Cargá DECK_MQTT_URL (y DECK_MQTT_TOPICS) en Coolify o en el entorno del agente.' };
    }
    return {
      configured: true, connected: this.connected,
      host: this.config.host, port: this.config.port,
      protocol: this.config.protocol,
      subscriptions: [...this.subscriptions],
      lastError: this.lastError, lastConnectedAt: this.lastConnectedAt,
      values: [...this.values.entries()].map(([topic, v]) => ({ topic, ...v })),
    };
  }
  value(topic) {
    if (this.values.has(topic)) return { topic, ...this.values.get(topic) };
    for (const [t, v] of this.values) {
      if (topicMatches(topic, t)) return { topic: t, ...v };
    }
    return null;
  }
  start() {
    if (!this.config || this.socket) return;
    this.stopped = false;
    this.connect();
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.pingTimer);
    try { this.socket?.write(buildDisconnect()); } catch { /* ya cerrado */ }
    this.socket?.destroy();
    this.socket = null;
    this.connected = false;
  }
  connect() {
    const { protocol, host, port } = this.config;
    const parser = new MqttParser();
    const socket = protocol === 'mqtts'
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });
    this.socket = socket;
    socket.setTimeout(15000);
    const onReady = () => {
      socket.write(buildConnect({
        clientId: this.config.clientId,
        username: this.config.username, password: this.config.password,
      }));
    };
    socket.once(protocol === 'mqtts' ? 'secureConnect' : 'connect', onReady);
    socket.on('data', (chunk) => {
      let packets;
      try { packets = parser.push(chunk); } catch (e) {
        this.lastError = `Protocolo MQTT inválido: ${e.message}`;
        socket.destroy();
        return;
      }
      for (const p of packets) this.handle(p);
    });
    socket.on('timeout', () => socket.destroy(new Error('timeout')));
    socket.on('error', (e) => { this.lastError = `MQTT: ${e.message}`; });
    socket.on('close', () => {
      const wasConnected = this.connected;
      this.connected = false;
      clearInterval(this.pingTimer);
      for (const { reject } of this.pendingPuback.values()) {
        reject(new Error('Conexión MQTT cerrada'));
      }
      this.pendingPuback.clear();
      if (this.socket === socket) this.socket = null;
      if (!this.stopped) {
        if (!wasConnected) this.attempt += 1; else this.attempt = 0;
        const delay = Math.min(60000, this.reconnectBaseMs * 2 ** Math.min(5, this.attempt));
        this.reconnectTimer = setTimeout(() => this.connect(), delay);
        this.reconnectTimer.unref?.();
      }
    });
  }
  handle(p) {
    if (p.type === 2) { // CONNACK
      const code = p.body[1];
      if (code !== 0) {
        this.lastError = `MQTT: el broker rechazó la conexión (código ${code}). Revisá usuario/clave.`;
        this.socket?.destroy();
        return;
      }
      this.connected = true;
      this.attempt = 0;
      this.lastError = null;
      this.lastConnectedAt = new Date().toISOString();
      this.socket.setTimeout(0);
      if (this.subscriptions.size) {
        this.socket.write(buildSubscribe(this.nextId(),
          [...this.subscriptions].map((topic) => ({ topic, qos: 1 }))));
      }
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        try { this.socket?.write(buildPing()); } catch { /* close lo maneja */ }
      }, 30000);
      this.pingTimer.unref?.();
    } else if (p.type === 3) { // PUBLISH entrante
      const msg = parsePublish(p);
      const entry = { payload: msg.payload.slice(0, 2000),
        at: new Date().toISOString(), retain: msg.retain };
      this.values.set(msg.topic, entry);
      if (this.values.size > 200) {
        this.values.delete(this.values.keys().next().value);
      }
      if (msg.qos === 1 && msg.packetId) {
        try { this.socket?.write(buildPuback(msg.packetId)); } catch { /* ok */ }
      }
      try { this.onMessage?.({ topic: msg.topic, ...entry }); } catch { /* aislado */ }
    } else if (p.type === 4) { // PUBACK
      const id = p.body.readUInt16BE(0);
      const pending = this.pendingPuback.get(id);
      if (pending) { this.pendingPuback.delete(id); pending.resolve(); }
    }
    // SUBACK (9) y PINGRESP (13): nada que hacer.
  }
  nextId() {
    this.packetSeq = (this.packetSeq % 65535) + 1;
    return this.packetSeq;
  }
  async subscribe(topic) {
    const t = String(topic || '').trim().slice(0, 200);
    if (!t) return { ok: false, error: 'Falta el topic.' };
    this.subscriptions.add(t);
    if (this.connected) {
      this.socket.write(buildSubscribe(this.nextId(), [{ topic: t, qos: 1 }]));
    }
    return { ok: true, topic: t, connected: this.connected };
  }
  async publish(topic, payload, { qos = 1, retain = false } = {}) {
    const t = String(topic || '').trim().slice(0, 200);
    if (!t || /[+#]/.test(t)) return { ok: false, error: 'Topic inválido para publicar.' };
    if (!this.config) return { ok: false, error: this.status().error };
    if (!this.connected) {
      return { ok: false, error: `Sin conexión con el broker MQTT${this.lastError ? `: ${this.lastError}` : ''}` };
    }
    const id = this.nextId();
    const body = String(payload ?? '').slice(0, 4000);
    this.socket.write(buildPublish({ topic: t, payload: body, qos, retain, packetId: id }));
    this.values.set(t, { payload: body, at: new Date().toISOString(), retain });
    if (qos === 0) return { ok: true, topic: t };
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingPuback.delete(id);
        resolve({ ok: false, error: 'El broker no confirmó la publicación (PUBACK).' });
      }, 8000);
      timer.unref?.();
      this.pendingPuback.set(id, {
        resolve: () => { clearTimeout(timer); resolve({ ok: true, topic: t }); },
        reject: (e) => { clearTimeout(timer); resolve({ ok: false, error: e.message }); },
      });
    });
  }
}
