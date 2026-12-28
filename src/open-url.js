// Apertura de atajos web en la PC (v0.26.0).
//
// Jorge: «los atajos webs deben abrir en la pc no en el telefono».
// El panel (teléfono) solo pide; quien abre es el agente local, en el
// navegador predeterminado de la PC, con comandos fijos por SO y sin
// shell: la URL viaja como un único argumento, nunca interpolada.
// En modo público/demo/servidor no se abre nada: ni en el servidor ni
// en el teléfono; se responde «Solo con agente local».

import { spawn } from 'node:child_process';

export const MAX_URL_LENGTH = 2048;
export const SOLO_AGENTE_LOCAL = 'Solo con agente local: este atajo abre en la PC donde corre el agente. Instalá Deck KNJ en tu PC y conectá el teléfono a ese agente.';

// Validación estricta: solo http/https, sin credenciales embebidas
// (usuario:clave@host), sin espacios/controles y con límite de largo.
export function validateWebUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, code: 'url-vacia', error: 'Falta la URL del atajo. Configurala en el editor.' };
  }
  if (/[\u0000-\u001f\u007f]/.test(raw)) {
    return { ok: false, code: 'url-invalida', error: 'URL inválida: no puede tener caracteres de control.' };
  }
  const value = raw.trim();
  if (value.length > MAX_URL_LENGTH) {
    return { ok: false, code: 'url-larga', error: `URL demasiado larga (máximo ${MAX_URL_LENGTH} caracteres).` };
  }
  if (/[\s\u0000-\u001f\u007f]/.test(value)) {
    return { ok: false, code: 'url-invalida', error: 'URL inválida: no puede tener espacios ni caracteres de control.' };
  }
  let parsed;
  try { parsed = new URL(value); } catch {
    return { ok: false, code: 'url-invalida', error: `URL inválida: ${value.slice(0, 120)}` };
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, code: 'url-protocolo', error: 'Solo se abren URLs http:// o https:// en la PC.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, code: 'url-credenciales', error: 'La URL no puede llevar usuario ni contraseña embebidos.' };
  }
  if (!parsed.hostname) {
    return { ok: false, code: 'url-invalida', error: 'URL inválida: falta el host.' };
  }
  return { ok: true, url: parsed.href, host: parsed.host };
}

// Comando fijo por SO para abrir en el navegador predeterminado.
// Windows: rundll32 url.dll,FileProtocolHandler (sin cmd/start, sin shell).
export function openUrlCommand(url, platform = process.platform) {
  if (platform === 'win32') return ['rundll32', ['url.dll,FileProtocolHandler', url]];
  if (platform === 'darwin') return ['open', [url]];
  return ['xdg-open', [url]];
}

// Abre la URL en la PC. spawnImpl inyectable para tests/smoke (no se
// abre un navegador real). Devuelve { ok, url, host } o el error exacto.
export function openUrlOnPc(raw, { platform = process.platform, spawnImpl = spawn } = {}) {
  const valid = validateWebUrl(raw);
  if (!valid.ok) return valid;
  const [cmd, args] = openUrlCommand(valid.url, platform);
  try {
    const child = spawnImpl(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child?.on?.('error', () => { /* el proceso hijo no debe tumbar el agente */ });
    child?.unref?.();
  } catch (e) {
    return { ok: false, code: 'abrir-fallo', error: `No se pudo abrir en la PC (${cmd}): ${e.message}` };
  }
  return { ok: true, url: valid.url, host: valid.host, label: 'Abierta en la PC' };
}

// Rate limit simple por identidad (dispositivo/admin): ventana móvil.
export class OpenUrlRateLimit {
  constructor({ max = 20, windowMs = 60_000 } = {}) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map(); // identidad -> [timestamps]
  }

  // true si puede abrir ahora (y registra el intento).
  allow(identity, now = Date.now()) {
    const key = String(identity || 'admin');
    const recent = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
}
