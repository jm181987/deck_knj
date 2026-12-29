// Actualización desde GitHub Releases (v0.16.0).
//
// - Chequeo periódico y al arrancar contra la API pública de GitHub
//   (sin token), con caché + ETag para no martillar la API.
// - Solo se aceptan URLs de github.com/jm181987/deck_knj/releases:
//   cualquier otra URL (página o asset) se descarta/rechaza.
// - v0.28.0: la app de PC se actualiza SOLA por defecto (chequeo
//   periódico -> descarga verificada -> instalación silenciosa ->
//   reinicio), configurable desde el panel; el botón manual sigue.
//   Nunca en modo público/demo (Coolify se actualiza por deploy).
// - Si la release trae SHA256SUMS.txt se verifica el SHA-256 del
//   asset y, si no coincide, NO se ejecuta nada. Sin SHA256SUMS se
//   verifica tamaño + HTTPS y se declara en el resultado.

import { createHash } from 'node:crypto';
import { spawn as spawnChild, execFile } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

export const UPDATE_REPO = 'jm181987/deck_knj';
export const UPDATE_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
export const RELEASES_URL = `https://github.com/${UPDATE_REPO}/releases`;
export const UPDATE_INSTRUCTIONS =
  'Agente local: se actualiza solo cuando hay release nueva (configurable '
  + 'en Actualización y diagnóstico; el botón «Actualizar ahora» sigue). '
  + 'Coolify/servidor: se actualiza por deploy, nunca desde el panel. '
  + 'La app Android no se actualiza en silencio: Android pide tu '
  + 'confirmación para instalar el APK nuevo.';

export const UPDATE_ENV_VARS = [
  ['DECK_UPDATE_CHECK', '1/0: chequeo de releases de GitHub al arrancar y periódico (default 1). 0 lo desactiva.'],
  ['DECK_UPDATE_INTERVAL_HOURS', 'Horas entre chequeos de actualización (default 6, mínimo 1, máximo 168).'],
  ['DECK_UPDATE_AUTO', '1/0: instalar sola la release nueva en el agente local (default 1). 0 = solo avisar con el banner.'],
];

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
    if (na !== null) return -1;
    if (nb !== null) return 1;
    return xa < xb ? -1 : 1;
  }
  return 0;
}

// --- Allowlist de URLs: solo releases de este repo en github.com ---
const RELEASE_PAGE_RE = new RegExp(
  `^https://github\\.com/${UPDATE_REPO}/releases(?:/tag/[^/\\s]+)?/?$`);
const ASSET_URL_RE = new RegExp(
  `^https://github\\.com/${UPDATE_REPO}/releases/download/[^/\\s]+/[^/\\s]+$`);

export function isAllowedReleaseUrl(url) {
  return typeof url === 'string' && RELEASE_PAGE_RE.test(url);
}
export function isAllowedAssetUrl(url) {
  return typeof url === 'string' && ASSET_URL_RE.test(url);
}

// Assets saneados: nombre sin rutas, URL en allowlist, tamaño numérico.
export function sanitizeAssets(assets) {
  if (!Array.isArray(assets)) return [];
  const out = [];
  for (const a of assets) {
    const name = typeof a?.name === 'string' ? basename(a.name) : '';
    const url = a?.browser_download_url;
    if (!name || name !== a.name || !isAllowedAssetUrl(url)) continue;
    if (basename(new URL(url).pathname) !== name) continue;
    out.push({
      name,
      url,
      size: Number.isFinite(Number(a.size)) && Number(a.size) >= 0
        ? Number(a.size) : null,
    });
  }
  return out;
}

// Asset instalable según SO. null si la release no lo trae.
export function pickUpdateAsset(assets, platform = process.platform) {
  const list = Array.isArray(assets) ? assets : [];
  if (platform === 'win32') return list.find((a) => a.name === 'DeckKNJ-Setup.exe') || null;
  if (platform === 'linux') return list.find((a) => /-linux\.tar\.gz$/.test(a.name)) || null;
  if (platform === 'darwin') return list.find((a) => /-macos\.zip$/.test(a.name)) || null;
  if (platform === 'android') return list.find((a) => a.name === 'DeckKNJ.apk') || null;
  return null;
}

export function parseSha256Sums(text) {
  const map = new Map();
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.trim().match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
    if (m) map.set(basename(m[2].trim()), m[1].toLowerCase());
  }
  return map;
}

export const sha256Hex = (buf) => createHash('sha256').update(buf).digest('hex');

const baseResult = (current) => ({
  ok: true, current, actual: current, latest: null, ultima: null,
  updateAvailable: false, hayActualizacion: false,
  url: RELEASES_URL, assets: [], instructions: UPDATE_INSTRUCTIONS,
  error: null, checkedAt: null, enabled: true,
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
  result.ultima = result.latest;
  result.tag = String(tag);
  // Solo páginas de releases de este repo; otra URL se reemplaza.
  result.url = isAllowedReleaseUrl(release.html_url) ? release.html_url : RELEASES_URL;
  result.assets = sanitizeAssets(release.assets);
  result.publishedAt = typeof release.published_at === 'string' ? release.published_at : null;
  const cmp = compareSemver(result.latest, current);
  result.updateAvailable = cmp !== null && cmp > 0;
  result.hayActualizacion = result.updateAvailable;
  return result;
}

export function updateConfigFromEnv(env = {}) {
  const raw = String(env.DECK_UPDATE_CHECK ?? '').trim().toLowerCase();
  const enabled = !['0', 'false', 'no', 'off'].includes(raw);
  let hours = Number(env.DECK_UPDATE_INTERVAL_HOURS);
  if (!Number.isFinite(hours) || hours <= 0) hours = 6;
  hours = Math.max(1, Math.min(168, hours));
  const rawAuto = String(env.DECK_UPDATE_AUTO ?? '').trim().toLowerCase();
  const auto = !['0', 'false', 'no', 'off'].includes(rawAuto);
  return { enabled, auto, intervalMs: Math.round(hours * 60 * 60_000) };
}

export class UpdateChecker {
  constructor({
    current,
    fetchImpl = null,
    cacheMs = 6 * 60 * 60_000,
    errorCacheMs = 15 * 60_000,
    timeoutMs = 4000,
    url = UPDATE_URL,
    enabled = true,
    intervalMs = null,
    now = () => Date.now(),
    onCheck = null,
  } = {}) {
    this.current = current;
    this.fetchImpl = fetchImpl || ((...a) => fetch(...a));
    this.cacheMs = Math.max(60 * 60_000, cacheMs); // nunca < 1 h de caché
    this.errorCacheMs = errorCacheMs;
    this.timeoutMs = timeoutMs;
    this.url = url;
    this.enabled = enabled !== false;
    this.intervalMs = Math.max(60 * 60_000, intervalMs || this.cacheMs);
    this.now = now;
    this.cache = null; // { at, result }
    this.etag = null;
    this.timer = null;
    this.inFlight = null;
    this.running = false; // intención de marcha (main o panel)
    this.onCheck = onCheck; // v0.28.0: tras cada chequeo (auto-update)
  }
  statusSnapshot() {
    const cached = this.cache?.result || null;
    return {
      enabled: this.enabled,
      intervalHours: this.intervalMs / 3600_000,
      intervalMs: this.intervalMs,
      running: Boolean(this.timer),
      current: this.current,
      latest: cached?.latest || null,
      updateAvailable: Boolean(cached?.updateAvailable),
      checkedAt: cached?.checkedAt || null,
      error: cached?.error || null,
    };
  }
  // Configuración en caliente desde el panel (v0.22.0). start=true
  // expresa intención de marcha; sin eso solo cambia enabled/intervalo
  // y el arranque principal sigue mandando.
  configure({ enabled = undefined, intervalMs = undefined,
    intervalHours = undefined, start = undefined } = {}) {
    const wasEnabled = this.enabled;
    const wasInterval = this.intervalMs;
    if (enabled !== undefined) this.enabled = Boolean(enabled);
    const nextInterval = intervalMs !== undefined
      ? Number(intervalMs)
      : (intervalHours !== undefined ? Number(intervalHours) * 3600_000 : undefined);
    if (nextInterval !== undefined && Number.isFinite(nextInterval) && nextInterval > 0) {
      this.intervalMs = Math.max(60 * 60_000,
        Math.min(168 * 3600_000, Math.round(nextInterval)));
      this.cacheMs = this.intervalMs;
    }
    if (start !== undefined) this.running = Boolean(start);
    if (wasEnabled !== this.enabled || wasInterval !== this.intervalMs) {
      this.cache = null;
      this.etag = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.running && this.enabled) {
      this.check().catch(() => {});
      this.timer = setInterval(() => { this.check().catch(() => {}); }, this.intervalMs);
      this.timer.unref?.();
    }
    return this.statusSnapshot();
  }
  // Chequeo al arrancar + periódico. No bloquea el arranque.
  start() {
    this.running = true;
    if (!this.enabled || this.timer) return;
    this.check().catch(() => {});
    this.timer = setInterval(() => { this.check().catch(() => {}); }, this.intervalMs);
    this.timer.unref?.();
  }
  stop() {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  async check({ force = false } = {}) {
    if (!this.enabled) {
      return { ...baseResult(this.current), enabled: false,
        error: 'Chequeo de actualizaciones desactivado (DECK_UPDATE_CHECK=0).' };
    }
    if (!force && this.cache) {
      const ttl = this.cache.result.error ? this.errorCacheMs : this.cacheMs;
      if (this.now() - this.cache.at < ttl) return { ...this.cache.result };
    }
    if (this.inFlight) return this.inFlight;
    this.inFlight = (async () => {
      const result = await this.fetchLatest();
      this.cache = { at: this.now(), result };
      try { this.onCheck?.({ ...result }); } catch { /* nunca rompe el chequeo */ }
      return { ...result };
    })();
    try { return await this.inFlight; } finally { this.inFlight = null; }
  }
  async fetchLatest() {
    const result = baseResult(this.current);
    try {
      const headers = {
        Accept: 'application/vnd.github+json',
        'User-Agent': `DeckKNJ/${this.current} (+https://deck.knjpro.site)`,
      };
      if (this.etag) headers['If-None-Match'] = this.etag;
      const res = await this.fetchImpl(this.url, {
        headers,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (res.status === 304 && this.cache) {
        return { ...this.cache.result, checkedAt: new Date(this.now()).toISOString() };
      }
      const etag = res.headers?.get?.('etag');
      if (etag) this.etag = etag;
      if (res.status === 404) {
        result.error = 'Todavía no hay releases publicadas en GitHub.';
        result.checkedAt = new Date(this.now()).toISOString();
        return result;
      }
      if (!res.ok) {
        result.error = `GitHub respondió HTTP ${res.status} al buscar actualizaciones.`;
        result.checkedAt = new Date(this.now()).toISOString();
        return result;
      }
      const evaluated = evaluateRelease(this.current, await res.json());
      evaluated.checkedAt = new Date(this.now()).toISOString();
      return evaluated;
    } catch (e) {
      result.error = e?.name === 'TimeoutError' || e?.name === 'AbortError'
        ? 'GitHub tardó demasiado al buscar actualizaciones.'
        : 'Sin conexión con GitHub para buscar actualizaciones.';
      result.checkedAt = new Date(this.now()).toISOString();
      return result;
    }
  }
}

const defaultExec = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 120_000, windowsHide: true }, (err, stdout, stderr) => {
    resolve({ ok: !err, stdout: String(stdout || ''),
      error: err ? String(stderr || err.message).split('\n')[0] : null });
  });
});

// Descarga + verificación + instalación de la última release.
// Todo inyectable para tests: fetch, spawn, exec y reinicio.
export class AutoUpdater {
  constructor({
    checker,
    current,
    platform = process.platform,
    publicMode = false,
    fetchImpl = null,
    downloadDir,
    rootDir,
    spawnImpl = null,
    execImpl = null,
    restartImpl = null,
    env = {},
    now = () => Date.now(),
    statePath = null,
  } = {}) {
    this.checker = checker;
    this.current = current;
    this.platform = platform;
    this.publicMode = Boolean(publicMode);
    this.fetchImpl = fetchImpl || ((...a) => fetch(...a));
    this.downloadDir = downloadDir;
    this.rootDir = rootDir;
    this.spawnImpl = spawnImpl || ((...a) => spawnChild(...a));
    this.execImpl = execImpl || defaultExec;
    this.restartImpl = restartImpl;
    this.env = env;
    this.now = now;
    this.applying = false;
    this.lastResult = null;
    // v0.28.0: registro persistente de la última actualización y de
    // los intentos automáticos (sobrevive al reinicio del agente).
    this.statePath = statePath;
    this.state = { lastResult: null, pending: null, attempts: {} };
    this.loadState();
    this.reconcilePending();
  }

  loadState() {
    if (!this.statePath) return;
    try {
      const raw = JSON.parse(readFileSync(this.statePath, 'utf8'));
      if (raw && typeof raw === 'object') {
        this.state = {
          lastResult: raw.lastResult || null,
          pending: raw.pending || null,
          attempts: raw.attempts && typeof raw.attempts === 'object' ? raw.attempts : {},
        };
        this.lastResult = this.state.lastResult;
      }
    } catch { /* sin registro previo */ }
  }

  saveState() {
    if (!this.statePath) return;
    try {
      mkdirSync(join(this.statePath, '..'), { recursive: true });
      writeFileSync(this.statePath, JSON.stringify(this.state, null, 2));
    } catch { /* el registro nunca rompe la actualización */ }
  }

  // Si el agente anterior lanzó la instalación y este proceso ya es la
  // versión destino, la actualización se confirma como exitosa.
  reconcilePending() {
    const pending = this.state.pending;
    if (!pending) return;
    if (compareSemver(this.current, pending.to) === 0) {
      this.state.lastResult = { ok: true, updated: true, auto: Boolean(pending.auto),
        from: pending.from, to: pending.to,
        at: new Date(this.now()).toISOString(),
        message: `Deck KNJ se actualizó solo de v${pending.from} a v${pending.to}.` };
      this.lastResult = this.state.lastResult;
      delete this.state.attempts[pending.to];
    }
    this.state.pending = null;
    this.saveState();
  }

  attemptsFor(version) {
    return this.state.attempts[String(version)] || { count: 0, nextRetryAt: null, error: null };
  }

  recordAttempt(version, error, nextRetryAt) {
    const prev = this.attemptsFor(version);
    this.state.attempts[String(version)] = {
      count: (prev.count || 0) + 1,
      lastAttemptAt: new Date(this.now()).toISOString(),
      nextRetryAt: nextRetryAt ? new Date(nextRetryAt).toISOString() : null,
      error: error || null,
    };
    this.saveState();
    return this.state.attempts[String(version)];
  }

  clearAttempts(version) {
    if (this.state.attempts[String(version)]) {
      delete this.state.attempts[String(version)];
      this.saveState();
    }
  }

  // Estado para editor/panel: si este cliente puede aplicar acá.
  async status({ admin = false } = {}) {
    const info = await this.checker.check();
    const asset = pickUpdateAsset(info.assets, this.platform);
    return {
      ...info,
      platform: this.platform,
      publicMode: this.publicMode,
      asset: asset ? { name: asset.name, size: asset.size } : null,
      canApply: Boolean(admin && !this.publicMode && info.updateAvailable && asset),
      applyBlockedReason: this.publicMode
        ? 'En servidor/Coolify la actualización es por deploy, no desde el panel.'
        : (!asset && info.updateAvailable
          ? `La release no trae instalador para ${this.platform}; descargalo a mano.`
          : null),
      applying: this.applying,
      lastResult: this.lastResult,
      auto: this.autoStatus ? this.autoStatus() : null,
      androidNote: 'La app Android no se actualiza en silencio: Android '
        + 'pide tu confirmación para instalar el APK nuevo.',
    };
  }

  async download(url) {
    if (!isAllowedAssetUrl(url)) {
      const e = new Error(`URL de descarga fuera de la allowlist de releases: ${url}`);
      e.code = 'url-no-permitida';
      throw e;
    }
    const res = await this.fetchImpl(url, {
      headers: { 'User-Agent': `DeckKNJ/${this.current} (+https://deck.knjpro.site)` },
      redirect: 'follow',
      signal: AbortSignal.timeout(180_000),
    });
    if (!res.ok) throw new Error(`GitHub respondió HTTP ${res.status} al descargar la actualización.`);
    return Buffer.from(await res.arrayBuffer());
  }

  async apply({ auto = false } = {}) {
    if (this.publicMode) {
      return { ok: false, status: 403,
        error: 'En modo público/servidor no se actualiza desde el panel: Coolify se actualiza por deploy.',
        url: RELEASES_URL };
    }
    if (this.applying) {
      return { ok: false, status: 409, error: 'Ya hay una actualización en curso.' };
    }
    this.applying = true;
    try {
      const result = await this.applyInner();
      this.lastResult = { ...result, auto: Boolean(auto),
        at: new Date(this.now()).toISOString() };
      this.state.lastResult = this.lastResult;
      if (!auto && result.ok && result.to) this.clearAttempts(result.to);
      if (result.ok && result.updated && result.to) {
        // Pendiente hasta que el agente nuevo confirme su versión.
        this.state.pending = { from: result.from || this.current,
          to: result.to, auto: Boolean(auto),
          at: new Date(this.now()).toISOString() };
      }
      this.saveState();
      return result;
    } catch (e) {
      const result = { ok: false, status: e.code === 'url-no-permitida' ? 400 : 502,
        error: e.message, url: RELEASES_URL };
      this.lastResult = { ...result, auto: Boolean(auto),
        at: new Date(this.now()).toISOString() };
      this.state.lastResult = this.lastResult;
      this.saveState();
      return result;
    } finally {
      this.applying = false;
    }
  }

  async applyInner() {
    const info = await this.checker.check({ force: true });
    if (info.error && !info.latest) {
      return { ok: false, status: 502, error: info.error, url: info.url };
    }
    if (!info.updateAvailable) {
      return { ok: true, updated: false, current: this.current, latest: info.latest,
        message: `Ya estás en la última versión (${this.current}).`, url: info.url };
    }
    const asset = pickUpdateAsset(info.assets, this.platform);
    if (!asset) {
      return { ok: false, status: 404, url: info.url,
        error: `La release ${info.latest} no trae instalador para ${this.platform}. Descargalo a mano desde la release.` };
    }
    if (!isAllowedAssetUrl(asset.url)) {
      return { ok: false, status: 400, url: info.url,
        error: 'URL de descarga fuera de la allowlist de releases; no se descargó nada.' };
    }

    const buf = await this.download(asset.url);
    if (asset.size !== null && buf.length !== asset.size) {
      return { ok: false, status: 502, url: info.url,
        error: `Descarga incompleta: ${asset.name} pesa ${buf.length} bytes y la release declara ${asset.size}. No se ejecutó nada.` };
    }

    // Verificación SHA-256 si la release trae SHA256SUMS.txt.
    let verified = 'size-https';
    let verifyNote = 'La release no trae SHA256SUMS.txt: se verificó tamaño + HTTPS de github.com.';
    const sumsAsset = (info.assets || []).find((a) => a.name === 'SHA256SUMS.txt');
    if (sumsAsset) {
      const sums = parseSha256Sums((await this.download(sumsAsset.url)).toString('utf8'));
      const expected = sums.get(asset.name);
      if (!expected) {
        return { ok: false, status: 502, url: info.url,
          error: `SHA256SUMS.txt no trae la suma de ${asset.name}. No se ejecutó nada.` };
      }
      const actual = sha256Hex(buf);
      if (actual !== expected) {
        return { ok: false, status: 502, url: info.url,
          error: `Checksum SHA-256 no coincide para ${asset.name} (esperado ${expected}, descargado ${actual}). No se ejecutó nada.` };
      }
      verified = 'sha256';
      verifyNote = 'Checksum SHA-256 verificado contra SHA256SUMS.txt de la release.';
    }

    await mkdir(this.downloadDir, { recursive: true });
    const file = join(this.downloadDir, asset.name);
    await writeFile(file, buf);

    if (this.platform === 'win32') {
      const child = this.spawnImpl(file,
        ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CLOSEAPPLICATIONS'],
        { detached: true, stdio: 'ignore', windowsHide: true });
      child?.unref?.();
      return { ok: true, updated: true, restarting: true, restartAgent: true,
        from: this.current, to: info.latest, asset: asset.name, file,
        verified, verifyNote, url: info.url,
        message: `Instalando Deck KNJ ${info.latest} en silencio; el agente y la bandeja se reinician solos.` };
    }
    if (this.platform === 'linux' || this.platform === 'darwin') {
      return this.installPackage({ info, asset, file, verified, verifyNote });
    }
    return { ok: false, status: 400, url: info.url,
      error: `Actualización automática no soportada en ${this.platform}; descargá el paquete a mano.` };
  }

  // Linux/macOS: extrae, valida que sea Deck KNJ de la versión
  // esperada, hace backup de lo actual e instala sobre la carpeta.
  async installPackage({ info, asset, file, verified, verifyNote }) {
    const staging = join(this.downloadDir, `staging-${info.latest}`);
    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    const extract = this.platform === 'linux'
      ? await this.execImpl('tar', ['-xzf', file, '-C', staging])
      : await this.execImpl('unzip', ['-o', '-q', file, '-d', staging]);
    if (!extract.ok) {
      return { ok: false, status: 502, url: info.url, file,
        error: `No pude extraer ${asset.name}: ${extract.error || 'error desconocido'}. Quedó descargado en ${file} para instalar a mano.` };
    }
    const pkgDir = await findPackageDir(staging);
    if (!pkgDir) {
      return { ok: false, status: 502, url: info.url, file,
        error: `El paquete ${asset.name} no trae un Deck KNJ válido. Quedó en ${file} para revisar a mano.` };
    }
    let pkg = null;
    try { pkg = JSON.parse(await readFile(join(pkgDir, 'package.json'), 'utf8')); } catch { /* inválido */ }
    if (pkg?.name !== 'deck-knj' || compareSemver(pkg.version, info.latest) !== 0) {
      return { ok: false, status: 502, url: info.url, file,
        error: `El paquete dice ser ${pkg?.name || '?'} ${pkg?.version || '?'} y la release es ${info.latest}. No se instaló nada.` };
    }
    if (!this.rootDir || !existsSync(join(this.rootDir, 'package.json'))) {
      return { ok: false, status: 500, url: info.url, file,
        error: `No reconozco la carpeta de instalación actual. Paquete verificado en ${file}: extraelo sobre tu carpeta de Deck KNJ y reiniciá el agente.` };
    }
    const entries = ['src', 'public', 'package.json', 'scripts',
      'start-deck.sh', 'start-deck.command', 'start-deck.bat'];
    const stamp = new Date(this.now()).toISOString().replace(/[:.]/g, '-');
    const backupDir = join(this.rootDir, `.deck-backup-${this.current}-${stamp}`);
    try {
      await mkdir(backupDir, { recursive: true });
      for (const entry of entries) {
        const from = join(this.rootDir, entry);
        if (existsSync(from)) await cp(from, join(backupDir, entry), { recursive: true });
      }
      for (const entry of entries) {
        const from = join(pkgDir, entry);
        if (!existsSync(from)) continue;
        await rm(join(this.rootDir, entry), { recursive: true, force: true });
        await cp(from, join(this.rootDir, entry), { recursive: true });
      }
    } catch (e) {
      // Rollback best-effort desde el backup.
      for (const entry of entries) {
        const back = join(backupDir, entry);
        if (!existsSync(back)) continue;
        await rm(join(this.rootDir, entry), { recursive: true, force: true }).catch(() => {});
        await cp(back, join(this.rootDir, entry), { recursive: true }).catch(() => {});
      }
      return { ok: false, status: 500, url: info.url, file,
        error: `Falló la instalación sobre ${this.rootDir} (${e.message}); se restauró el backup ${backupDir}.` };
    }
    const restart = await this.restartAgent();
    return { ok: true, updated: true, restarting: restart.restarting,
      restartAgent: restart.restartAgent, from: this.current, to: info.latest,
      asset: asset.name, file, backupDir, verified, verifyNote, url: info.url,
      message: `Deck KNJ ${info.latest} instalado sobre ${this.rootDir} (backup en ${backupDir}). ${restart.note}` };
  }

  // Reinicio según cómo corre el agente: systemd/launchd lo relanzan;
  // si no, un helper desacoplado espera y lo vuelve a levantar.
  async restartAgent() {
    if (this.restartImpl) return this.restartImpl();
    if (this.platform === 'linux' && this.env.INVOCATION_ID) {
      const child = this.spawnImpl('systemctl', ['--user', 'restart', 'deck-knj'],
        { detached: true, stdio: 'ignore' });
      child?.unref?.();
      return { restarting: true, restartAgent: false,
        note: 'systemd reinicia el servicio deck-knj.' };
    }
    if (this.platform === 'darwin') {
      return { restarting: true, restartAgent: true,
        note: 'El agente sale y launchd (KeepAlive) lo relanza con la versión nueva.' };
    }
    const helper = 'const {spawn}=require("node:child_process");'
      + 'setTimeout(()=>{const c=spawn(process.execPath,["src/agent.js"],'
      + `{cwd:${JSON.stringify(this.rootDir)},detached:true,stdio:"ignore"});c.unref();},1500);`;
    const child = this.spawnImpl(process.execPath, ['-e', helper],
      { detached: true, stdio: 'ignore' });
    child?.unref?.();
    return { restarting: true, restartAgent: true,
      note: 'El agente se reinicia solo en unos segundos.' };
  }
}

// --- v0.27.2: archivos actualizados bajo un proceso viejo ---
// Causa raíz del «Nivel inválido: control» en vivo: el instalador
// reemplazó public/ y src/ en disco, pero el proceso del agente siguió
// siendo el viejo en memoria. Como los estáticos se leen de disco en
// cada pedido, el editor se veía nuevo y la API respondía como la
// versión anterior. Defensa: el agente vigila la versión de
// package.json en disco; si difiere de la suya, se reinicia solo
// (helper desacoplado que relanza src/agent.js ya con el código nuevo).
export function diskVersion(rootDir, readImpl = null) {
  try {
    const raw = readImpl
      ? readImpl(join(rootDir, 'package.json'), 'utf8')
      : readFileSync(join(rootDir, 'package.json'), 'utf8');
    const version = JSON.parse(raw)?.version;
    return typeof version === 'string' && version ? version : null;
  } catch { return null; }
}

export function startDiskVersionWatch({ rootDir, current, intervalMs = 30_000,
  onMismatch = null, readImpl = null, setIntervalImpl = setInterval,
  clearIntervalImpl = clearInterval } = {}) {
  if (!rootDir || !current) return () => {};
  let stopped = false;
  const timer = setIntervalImpl(() => {
    if (stopped) return;
    const onDisk = diskVersion(rootDir, readImpl);
    if (onDisk && onDisk !== current) {
      stopped = true;
      clearIntervalImpl(timer);
      onMismatch?.({ current, onDisk });
    }
  }, intervalMs);
  timer?.unref?.();
  return () => { stopped = true; clearIntervalImpl(timer); };
}

async function findPackageDir(staging) {
  if (existsSync(join(staging, 'package.json'))) return staging;
  let names = [];
  try { names = await readdir(staging); } catch { return null; }
  for (const name of names) {
    const dir = join(staging, name);
    try {
      if ((await stat(dir)).isDirectory() && existsSync(join(dir, 'package.json'))) return dir;
    } catch { /* sigue */ }
  }
  return null;
}

// --- v0.28.0: auto-actualización de la app de PC ---
// Tras cada chequeo del UpdateChecker, si hay release nueva y la
// automática está prendida, instala sola: descarga verificada
// (SHA-256/tamaño, solo releases oficiales), instalación silenciosa y
// reinicio vía onRestart. Guardas: nunca en servidor/demo, nunca en
// medio de una acción de control (isBusy -> reintenta en 2 min sin
// gastar intento), reintentos acotados por versión con backoff
// (15 min, 1 h, 6 h; máximo 3) para no entrar en loop. El botón
// manual sigue y limpia los intentos de esa versión.
export const AUTO_UPDATE_MAX_ATTEMPTS = 3;
export const AUTO_UPDATE_BACKOFF_MS = [15 * 60_000, 60 * 60_000, 6 * 60 * 60_000];
export const AUTO_UPDATE_BUSY_RETRY_MS = 2 * 60_000;

export class AutoUpdateScheduler {
  constructor({ checker, updater, auto = true, publicMode = false,
    isDemo = () => false, isBusy = () => false, onRestart = null,
    log = null, now = () => Date.now(),
    setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout } = {}) {
    this.checker = checker;
    this.updater = updater;
    this.auto = auto !== false;
    this.publicMode = Boolean(publicMode);
    this.isDemo = isDemo;
    this.isBusy = isBusy;
    this.onRestart = onRestart;
    this.log = log;
    this.now = now;
    this.setTimeoutImpl = setTimeoutImpl;
    this.clearTimeoutImpl = clearTimeoutImpl;
    this.timer = null;
    this.running = false;
    this.lastDecision = null;
    if (this.updater) this.updater.autoStatus = () => this.status();
  }

  configure({ auto = undefined } = {}) {
    if (auto !== undefined) this.auto = Boolean(auto);
    if (!this.auto && this.timer) {
      this.clearTimeoutImpl(this.timer);
      this.timer = null;
    }
    // Al prenderla, evaluar ya con lo último chequeado.
    if (this.auto && this.checker?.cache?.result) {
      this.maybeUpdate(this.checker.cache.result).catch(() => {});
    }
    return this.status();
  }

  status() {
    const latest = this.checker?.cache?.result?.latest || null;
    const attempts = latest ? this.updater?.attemptsFor(latest) : null;
    return {
      auto: this.auto,
      enabled: Boolean(this.checker?.enabled),
      blocked: this.publicMode ? 'servidor' : (this.isDemo() ? 'demo' : null),
      maxAttempts: AUTO_UPDATE_MAX_ATTEMPTS,
      attempts: attempts?.count || 0,
      nextRetryAt: attempts?.nextRetryAt || null,
      lastError: attempts?.error || null,
      lastDecision: this.lastDecision,
      lastResult: this.updater?.lastResult || null,
    };
  }

  scheduleRetry(delayMs, info) {
    if (this.timer) this.clearTimeoutImpl(this.timer);
    this.timer = this.setTimeoutImpl(() => {
      this.timer = null;
      this.maybeUpdate(info).catch(() => {});
    }, delayMs);
    this.timer?.unref?.();
  }

  stop() {
    if (this.timer) this.clearTimeoutImpl(this.timer);
    this.timer = null;
  }

  // Punto de entrada tras cada chequeo. Devuelve la decisión tomada
  // (también para tests): { action: 'install'|'skip'|'retry', reason }.
  async maybeUpdate(info) {
    const decide = (action, reason) => {
      this.lastDecision = { action, reason, at: new Date(this.now()).toISOString() };
      return this.lastDecision;
    };
    if (!info?.updateAvailable || !info.latest) return decide('skip', 'sin-actualizacion');
    if (!this.auto) return decide('skip', 'automatica-apagada');
    if (!this.checker?.enabled) return decide('skip', 'chequeo-apagado');
    if (!this.checker?.running) return decide('skip', 'sin-chequeo-periodico');
    if (this.publicMode) return decide('skip', 'servidor');
    if (this.isDemo()) return decide('skip', 'demo');
    if (this.running || this.updater?.applying) return decide('skip', 'en-curso');
    const attempts = this.updater.attemptsFor(info.latest);
    if ((attempts.count || 0) >= AUTO_UPDATE_MAX_ATTEMPTS) {
      return decide('skip', 'intentos-agotados');
    }
    if (attempts.nextRetryAt && Date.parse(attempts.nextRetryAt) > this.now()) {
      this.scheduleRetry(Date.parse(attempts.nextRetryAt) - this.now(), info);
      return decide('retry', 'esperando-backoff');
    }
    if (this.isBusy()) {
      // Acción de control en curso: no interrumpir; reintentar pronto
      // sin gastar un intento.
      this.scheduleRetry(AUTO_UPDATE_BUSY_RETRY_MS, info);
      return decide('retry', 'control-en-curso');
    }
    this.running = true;
    try {
      this.log?.info?.('Auto-actualización: instalando release nueva',
        { from: this.updater.current, to: info.latest });
      const result = await this.updater.apply({ auto: true });
      if (result.ok && result.updated) {
        this.updater.clearAttempts(info.latest);
        decide('install', 'instalando');
        if (result.restartAgent) this.onRestart?.(result);
        return { ...this.lastDecision, result };
      }
      if (result.ok && !result.updated) return decide('skip', 'ya-actualizado');
      const count = (attempts.count || 0) + 1;
      const backoff = AUTO_UPDATE_BACKOFF_MS[
        Math.min(count - 1, AUTO_UPDATE_BACKOFF_MS.length - 1)];
      const nextRetryAt = count < AUTO_UPDATE_MAX_ATTEMPTS
        ? this.now() + backoff : null;
      this.updater.recordAttempt(info.latest, result.error || 'error', nextRetryAt);
      this.log?.warn?.('Auto-actualización falló; reintento acotado',
        { to: info.latest, attempt: count, error: result.error });
      if (nextRetryAt) this.scheduleRetry(backoff, info);
      return { ...decide('retry', 'fallo'), result };
    } finally {
      this.running = false;
    }
  }
}
