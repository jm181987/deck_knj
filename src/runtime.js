// Configuración de runtime por variables de entorno (Coolify/Docker).
// Precedencia: opción explícita > entorno > data/config.json > default.
//
//   PORT              Puerto HTTP (pisa config.port). Default 8766.
//   HOST              Interfaz de escucha (pisa config.host). Default 0.0.0.0.
//   DATA_DIR          Carpeta de config.json/state.json. Default <repo>/data.
//                     En Coolify: /app/data con volumen persistente.
//   DECK_PUBLIC       1/true/yes/on = modo público detrás de proxy HTTPS
//                     (Coolify/Traefik): nadie es admin por ser loopback,
//                     porque detrás del proxy todo llega desde el proxy.
//                     Editor, pairing y API exigen token.
//   DECK_ADMIN_TOKEN  Token admin fijado por entorno (mín. 16 caracteres).
//                     Se guarda solo su hash; rotarlo = cambiar la variable
//                     y redeployar. Quitar la variable NO revoca el último
//                     token: para revocarlo hay que fijar uno nuevo.
//   DECK_PUBLIC_URL   URL pública opcional (ej. https://deck.knjpro.site)
//                     para mostrar en logs y en el editor al emparejar.
//   DECK_MDNS         0 apaga el descubrimiento mDNS/Bonjour en modo local
//                     (default: encendido en local, apagado en público).

const TRUTHY = new Set(['1', 'true', 'yes', 'on']);
const FALSY = new Set(['0', 'false', 'no', 'off', '']);

export function parseBool(value, name) {
  if (value === undefined || value === null) return false;
  const v = String(value).trim().toLowerCase();
  if (TRUTHY.has(v)) return true;
  if (FALSY.has(v)) return false;
  throw new Error(`${name} debe ser 1/0, true/false, yes/no u on/off (vino "${value}")`);
}

export function runtimeFromEnv(env = {}, defaults = {}) {
  let port = defaults.port ?? 8766;
  if (env.PORT !== undefined && String(env.PORT).trim() !== '') {
    port = Number(env.PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`PORT inválido: "${env.PORT}" (debe ser un entero 1-65535)`);
    }
  }
  const host = (env.HOST && String(env.HOST).trim()) || defaults.host || '0.0.0.0';
  const dataDir = (env.DATA_DIR && String(env.DATA_DIR).trim()) || defaults.dataDir || null;
  const publicMode = parseBool(env.DECK_PUBLIC, 'DECK_PUBLIC');
  const mdns = env.DECK_MDNS === undefined ? !publicMode : parseBool(env.DECK_MDNS, 'DECK_MDNS');
  const adminToken = env.DECK_ADMIN_TOKEN ? String(env.DECK_ADMIN_TOKEN) : null;
  if (adminToken !== null && adminToken.length < 16) {
    throw new Error('DECK_ADMIN_TOKEN demasiado corto: usá al menos 16 caracteres (ideal: 32+ aleatorios)');
  }
  let publicUrl = env.DECK_PUBLIC_URL ? String(env.DECK_PUBLIC_URL).trim().replace(/\/$/, '') : null;
  if (publicUrl !== null && !/^https?:\/\/[^/\s]+/.test(publicUrl)) {
    throw new Error(`DECK_PUBLIC_URL inválida: "${env.DECK_PUBLIC_URL}" (ej. https://deck.knjpro.site)`);
  }
  return { port, host, dataDir, publicMode, adminToken, publicUrl, mdns };
}
