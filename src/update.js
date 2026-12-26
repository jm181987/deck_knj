// Aviso de actualización (v0.9.0): compara la versión del agente con la
// última release de GitHub (sin clave, caché de 6 h, timeout corto).
// Nunca rompe: sin releases o sin red devuelve latest null, el error
// honesto y updateAvailable false. No actualiza nada solo: avisa.

export const UPDATE_REPO = 'jm181987/deck_knj';
export const UPDATE_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
export const RELEASES_URL = `https://github.com/${UPDATE_REPO}/releases`;
export const UPDATE_INSTRUCTIONS =
  'Agente local: git pull en la carpeta de Deck KNJ y reiniciá el agente. '
  + 'Coolify: redeploy del servicio. La app Android se actualiza con el APK de la release.';

// Semver propio, suficiente para tags de release: [v]X.Y.Z[-pre][+build].
export function parseSemver(value) {
  const m = String(value || '').trim()
    .match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  return {
    major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : [],
  };
}

// -1 si a < b, 0 si iguales, 1 si a > b, null si alguna no es semver.
export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;
  for (const key of ['major', 'minor', 'patch']) {
    if (pa[key] !== pb[key]) return pa[key] < pb[key] ? -1 : 1;
  }
  // Una release estable es mayor que su prerelease (1.0.0 > 1.0.0-rc.1).
  if (!pa.prerelease.length && !pb.prerelease.length) return 0;
  if (!pa.prerelease.length) return 1;
  if (!pb.prerelease.length) return -1;
  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const xa = pa.prerelease[i];
    const xb = pb.prerelease[i];
    if (xa === undefined) return -1;
    if (xb === undefined) return 1;
    if (xa === xb) continue;
    const na = /^\d+$/.test(xa) ? Number(xa) : null;
    const nb = /^\d+$/.test(xb) ? Number(xb) : null;
    if (na !== null && nb !== null) return na < nb ? -1 : 1;
    if (na !== null) return -1; // numérico < alfanumérico
    if (nb !== null) return 1;
    return xa < xb ? -1 : 1;
  }
  return 0;
}

const baseResult = (current) => ({
  ok: true, current, latest: null, updateAvailable: false,
  url: RELEASES_URL, instructions: UPDATE_INSTRUCTIONS, error: null,
});

// Función pura: evalúa la respuesta de la API de GitHub ya parseada.
export function evaluateRelease(current, release) {
  const result = baseResult(current);
  const tag = release?.tag_name || release?.name || null;
  if (!tag || !parseSemver(tag)) {
    result.error = 'La última release de GitHub no trae una versión válida.';
    return result;
  }
  result.latest = String(tag).replace(/^v/i, '');
  result.url = typeof release.html_url === 'string' && release.html_url
    ? release.html_url : RELEASES_URL;
  const cmp = compareSemver(result.latest, current);
  result.updateAvailable = cmp !== null && cmp > 0;
  return result;
}

export class UpdateChecker {
  constructor({
    current,
    fetchImpl = null,
    cacheMs = 6 * 60 * 60_000,
    errorCacheMs = 15 * 60_000,
    timeoutMs = 4000,
    url = UPDATE_URL,
    now = () => Date.now(),
  } = {}) {
    this.current = current;
    this.fetchImpl = fetchImpl || ((...a) => fetch(...a));
    this.cacheMs = cacheMs;
    this.errorCacheMs = errorCacheMs;
    this.timeoutMs = timeoutMs;
    this.url = url;
    this.now = now;
    this.cache = null; // { at, result }
  }
  async check({ force = false } = {}) {
    if (!force && this.cache) {
      const ttl = this.cache.result.error ? this.errorCacheMs : this.cacheMs;
      if (this.now() - this.cache.at < ttl) return { ...this.cache.result };
    }
    const result = await this.fetchLatest();
    this.cache = { at: this.now(), result };
    return { ...result };
  }
  async fetchLatest() {
    const result = baseResult(this.current);
    try {
      const res = await this.fetchImpl(this.url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `DeckKNJ/${this.current} (+https://deck.knjpro.site)`,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (res.status === 404) {
        result.error = 'Todavía no hay releases publicadas en GitHub.';
        return result;
      }
      if (!res.ok) {
        result.error = `GitHub respondió HTTP ${res.status} al buscar actualizaciones.`;
        return result;
      }
      return evaluateRelease(this.current, await res.json());
    } catch (e) {
      result.error = e?.name === 'TimeoutError' || e?.name === 'AbortError'
        ? 'GitHub tardó demasiado al buscar actualizaciones.'
        : 'Sin conexión con GitHub para buscar actualizaciones.';
      return result;
    }
  }
}
