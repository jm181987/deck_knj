import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { writeJsonAtomic } from './robustness.js';
import { dirname, join } from 'node:path';

// Seguridad de Deck KNJ:
// - Pairing: código corto de un solo uso que el agente muestra en la PC
//   (consola + editor localhost). Al usarlo se consume y se genera otro.
// - Cada teléfono recibe un token persistente; en disco solo va su hash.
// - Token admin: se genera la primera vez y se muestra una sola vez en la
//   consola, o se fija con DECK_ADMIN_TOKEN (Coolify). El editor también
//   funciona desde localhost sin token, salvo en modo público
//   (DECK_PUBLIC=1), donde loopback no da admin: detrás del proxy todo
//   llega desde el proxy.
// - Intentos de pairing limitados (5 fallos => espera 5 minutos).

const hash = (s) => createHash('sha256').update(String(s)).digest('hex');
const eq = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
// Comparación en tiempo constante para secretos (webhooks). Hashea primero
// para que la longitud no filtre nada.
export const safeEqual = (a, b) => eq(hash(a ?? ''), hash(b ?? ''));

export const PROFILE_COLORS = ['blue', 'violet', 'green', 'amber', 'rose', 'cyan'];
export const PROFILE_AVATARS = ['📱', '🖥️', '🎮', '🎙️', '🏠', '💼', '⭐', '🚀'];
export function sanitizeProfile(raw = {}, current = {}) {
  const name = String(raw.name ?? current.name ?? 'Teléfono').trim().slice(0, 60) || 'Teléfono';
  const avatar = PROFILE_AVATARS.includes(raw.avatar) ? raw.avatar
    : (PROFILE_AVATARS.includes(current.avatar) ? current.avatar : '📱');
  const color = PROFILE_COLORS.includes(raw.color) ? raw.color
    : (PROFILE_COLORS.includes(current.color) ? current.color : 'blue');
  return { name, avatar, color };
}
export const deviceView = (d) => ({
  id: d.id, ...sanitizeProfile({}, d),
  createdAt: d.createdAt, lastSeenAt: d.lastSeenAt,
});

export class AuthStore {
  // adminToken (opcional, viene de DECK_ADMIN_TOKEN): fija el token admin
  // desde el entorno. Solo se guarda su hash. Si cambia entre arranques,
  // el hash se pisa y el token anterior deja de valer (rotación).
  constructor(dataDir, { adminToken = null } = {}) {
    this.path = join(dataDir, 'state.json');
    mkdirSync(dirname(this.path), { recursive: true });
    this.state = existsSync(this.path)
      ? JSON.parse(readFileSync(this.path, 'utf8'))
      : { devices: [], adminHash: null, webhooks: {} };
    this.state.devices ||= [];
    this.state.webhooks ||= {};
    this.adminTokenOnce = null;
    this.adminFromEnv = Boolean(adminToken);
    if (adminToken) {
      const h = hash(adminToken);
      if (this.state.adminHash !== h) { this.state.adminHash = h; this.save(); }
    } else if (!this.state.adminHash) {
      this.adminTokenOnce = randomBytes(24).toString('base64url');
      this.state.adminHash = hash(this.adminTokenOnce);
      this.save();
    }
    this.pairCode = this.newPairCode();
    this.pairFails = 0;
    this.pairLockedUntil = 0;
  }
  save() { writeJsonAtomic(this.path, this.state, { mode: 0o600 }); }
  reload() {
    if (existsSync(this.path)) this.state = JSON.parse(readFileSync(this.path, 'utf8'));
    this.state.devices ||= []; this.state.webhooks ||= {};
  }
  newPairCode() { return String(randomInt(0, 1_000_000)).padStart(6, '0'); }
  regeneratePairCode() { this.pairCode = this.newPairCode(); return this.pairCode; }

  pair(code, name = 'Teléfono', now = Date.now()) {
    if (now < this.pairLockedUntil) return { ok: false, error: 'Demasiados intentos. Esperá unos minutos.' };
    if (!eq(hash(code || ''), hash(this.pairCode))) {
      if (++this.pairFails >= 5) { this.pairLockedUntil = now + 5 * 60_000; this.pairFails = 0; }
      return { ok: false, error: 'Código incorrecto.' };
    }
    this.pairFails = 0;
    this.regeneratePairCode(); // un solo uso
    const token = randomBytes(32).toString('base64url');
    const device = {
      id: randomBytes(6).toString('hex'),
      ...sanitizeProfile({ name }),
      tokenHash: hash(token),
      createdAt: new Date(now).toISOString(),
      lastSeenAt: new Date(now).toISOString(),
    };
    this.state.devices.push(device);
    this.save();
    return { ok: true, token, deviceId: device.id, profile: deviceView(device) };
  }

  // Devuelve 'admin' | 'device' | null
  roleFor(token) {
    return this.identityFor(token)?.role ?? null;
  }
  // Identidad completa del token: { role, deviceId } o null.
  // deviceId solo para dispositivos emparejados (layout por teléfono);
  // el admin no es un dispositivo. Tocar lastSeenAt igual que roleFor.
  identityFor(token) {
    if (!token) return null;
    const h = hash(token);
    if (eq(h, this.state.adminHash)) return { role: 'admin', deviceId: null };
    const device = this.state.devices.find((d) => eq(h, d.tokenHash));
    if (device) {
      device.lastSeenAt = new Date().toISOString();
      return { role: 'device', deviceId: device.id };
    }
    return null;
  }
  hasDevice(id) {
    return this.state.devices.some((d) => d.id === id);
  }
  listDevices() { return this.state.devices.map(deviceView); }
  device(id) {
    const d = this.state.devices.find((x) => x.id === id);
    return d ? deviceView(d) : null;
  }
  updateDeviceProfile(id, raw = {}) {
    const d = this.state.devices.find((x) => x.id === id);
    if (!d) return null;
    Object.assign(d, sanitizeProfile(raw, d));
    this.save();
    return deviceView(d);
  }
  revokeDevice(id) {
    const before = this.state.devices.length;
    this.state.devices = this.state.devices.filter((d) => d.id !== id);
    if (this.state.devices.length !== before) { this.save(); return true; }
    return false;
  }
  setWebhookValue(name, value) {
    this.state.webhooks[name] = { value, at: new Date().toISOString() };
    this.save();
  }
  webhookValues() { return this.state.webhooks; }
}

export function isLoopback(req) {
  const ip = req.socket?.remoteAddress || '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}
