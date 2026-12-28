// Home Assistant vía REST API (v0.8.0). Token de larga duración SOLO en
// el agente: DECK_HA_TOKEN en el entorno o config local del dueño.
// Nunca viaja al panel ni se loguea. El panel pide entidad/acción; el
// agente valida dominio y servicio contra una allowlist fija.

export function loadHaConfig(env = {}, configHa = null) {
  const raw = env.DECK_HA_URL || configHa?.url || null;
  if (!raw) return null;
  let url;
  try { url = new URL(String(raw)); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  return {
    url: url.toString().replace(/\/$/, ''),
    host: url.host,
    token: env.DECK_HA_TOKEN
      || (configHa?.tokenEnv ? env[configHa.tokenEnv] : null)
      || configHa?.token || null,
  };
}
export const HA_ENV_VARS = [
  ['DECK_HA_URL', 'URL de tu Home Assistant, ej. http://192.168.1.10:8123 (solo en el agente/Coolify).'],
  ['DECK_HA_TOKEN', 'Token de larga duración de Home Assistant (Perfil → Seguridad → Tokens). Nunca va al panel.'],
];

// Dominios y servicios permitidos desde el panel/reglas. Nada fuera de esto.
export const HA_SERVICES = {
  switch: ['turn_on', 'turn_off', 'toggle'],
  input_boolean: ['turn_on', 'turn_off', 'toggle'],
  fan: ['turn_on', 'turn_off', 'toggle'],
  light: ['turn_on', 'turn_off', 'toggle'],
  scene: ['turn_on'],
  script: ['turn_on'],
  cover: ['open_cover', 'close_cover', 'stop_cover'],
  lock: ['lock', 'unlock'],
  climate: ['set_temperature', 'set_hvac_mode'],
};
const ENTITY_RE = /^[a-z_]+\.[a-z0-9_]+$/;
export const isValidEntityId = (id) => ENTITY_RE.test(String(id || ''));

export function entityView(e) {
  if (!e?.entity_id) return null;
  const attrs = e.attributes || {};
  return {
    entityId: e.entity_id,
    domain: e.entity_id.split('.')[0],
    name: attrs.friendly_name || e.entity_id,
    state: e.state,
    unit: attrs.unit_of_measurement || null,
    brightness: attrs.brightness != null
      ? Math.round(attrs.brightness / 255 * 100) : null,
    currentTemperature: attrs.current_temperature ?? null,
    temperature: attrs.temperature ?? null,
    hvacMode: attrs.hvac_mode || null,
    hvacModes: Array.isArray(attrs.hvac_modes) ? attrs.hvac_modes : null,
    lastChanged: e.last_changed || null,
  };
}

export class HomeAssistant {
  constructor(config, { fetchImpl = null } = {}) {
    this.config = config; // null o sin token = estado honesto
    this.fetchImpl = fetchImpl || ((...a) => fetch(...a));
    this.cache = { at: 0, entities: null };
  }
  get configured() { return Boolean(this.config?.url && this.config?.token); }
  setConfig(config) {
    this.config = config;
    this.cache = { at: 0, entities: null };
    return this.status();
  }
  status() {
    if (!this.config) {
      return { configured: false,
        error: 'Sin Home Assistant configurado en el agente. Cargá DECK_HA_URL y DECK_HA_TOKEN en Coolify o en el entorno del agente.' };
    }
    if (!this.config.token) {
      return { configured: false, host: this.config.host,
        hasToken: false,
        error: 'Falta el token de Home Assistant en el agente: cargalo en Conexiones o DECK_HA_TOKEN (token de larga duración).' };
    }
    return { configured: true, host: this.config.host, hasToken: true };
  }
  async request(path, { method = 'GET', body = null } = {}) {
    if (!this.configured) return { ok: false, code: 'sin-configurar', error: this.status().error };
    try {
      const res = await this.fetchImpl(`${this.config.url}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: false, code: `HTTP_${res.status}`,
          error: res.status === 401
            ? 'Home Assistant rechazó el token (HTTP 401). Revisá DECK_HA_TOKEN.'
            : `Home Assistant respondió HTTP ${res.status}.` };
      }
      return { ok: true, data };
    } catch (e) {
      return { ok: false,
        code: e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'red',
        error: 'No se pudo conectar con Home Assistant. Revisá DECK_HA_URL y que esté encendido.' };
    }
  }
  async health() {
    const started = Date.now();
    const r = await this.request('/api/');
    return { ...this.status(), ok: r.ok,
      code: r.ok ? 'ok' : (r.code || 'error'),
      error: r.ok ? null : r.error,
      latencyMs: Date.now() - started,
      checkedAt: new Date().toISOString() };
  }
  async test() { return this.health(); }
  // Descubrimiento para el editor: elegir entidad sin tipear IDs a ciegas.
  async entities({ domain = null, refresh = false } = {}) {
    if (!refresh && this.cache.entities && Date.now() - this.cache.at < 30000) {
      return { ok: true, entities: filterDomain(this.cache.entities, domain) };
    }
    const r = await this.request('/api/states');
    if (!r.ok) return r;
    const list = (Array.isArray(r.data) ? r.data : [])
      .map(entityView).filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name));
    this.cache = { at: Date.now(), entities: list };
    return { ok: true, entities: filterDomain(list, domain) };
  }
  // Dashboard completo (v0.20.0): agrupado por dominio con conteos,
  // encendidas, sensores y clima; una sola lectura /api/states cacheada.
  async dashboard() {
    const r = await this.entities({});
    if (!r.ok) return r;
    const byDomain = {};
    for (const e of r.entities) {
      byDomain[e.domain] ||= { domain: e.domain, total: 0, on: 0,
        off: 0, unavailable: 0, entities: [] };
      const g = byDomain[e.domain];
      g.total += 1;
      if (e.state === 'on') g.on += 1;
      else if (e.state === 'off') g.off += 1;
      else if (['unavailable', 'unknown'].includes(e.state)) g.unavailable += 1;
      if (g.entities.length < 12) g.entities.push(e);
    }
    const groups = Object.values(byDomain)
      .sort((a, b) => b.total - a.total);
    return { ok: true, host: this.config.host,
      total: r.entities.length,
      on: r.entities.filter((e) => e.state === 'on').length,
      unavailable: r.entities.filter((e) =>
        ['unavailable', 'unknown'].includes(e.state)).length,
      groups,
      lightsOn: r.entities.filter((e) => e.domain === 'light' && e.state === 'on'),
      climate: r.entities.filter((e) => e.domain === 'climate'),
      sensors: r.entities.filter((e) => e.domain === 'sensor').slice(0, 12),
    };
  }
  async state(entityId) {
    if (!isValidEntityId(entityId)) return { ok: false, error: 'Entidad inválida.' };
    const r = await this.request(`/api/states/${encodeURIComponent(entityId)}`);
    if (!r.ok) return r;
    return { ok: true, entity: entityView(r.data) };
  }
  async callService(entityId, service, data = {}) {
    if (!isValidEntityId(entityId)) return { ok: false, error: 'Entidad inválida.' };
    const domain = entityId.split('.')[0];
    const allowed = HA_SERVICES[domain] || [];
    if (!allowed.includes(service)) {
      return { ok: false,
        error: `Servicio ${domain}.${service} no permitido desde Deck KNJ.` };
    }
    const body = { entity_id: entityId };
    if (domain === 'light' && service === 'turn_on'
        && data.brightnessPct != null) {
      const pct = Math.max(1, Math.min(100, Math.round(Number(data.brightnessPct))));
      if (Number.isFinite(pct)) body.brightness_pct = pct;
    }
    if (domain === 'climate' && service === 'set_temperature'
        && Number.isFinite(Number(data.temperature))) {
      body.temperature = Number(data.temperature);
    }
    if (domain === 'climate' && service === 'set_hvac_mode' && data.hvacMode) {
      body.hvac_mode = String(data.hvacMode).slice(0, 30);
    }
    const r = await this.request(`/api/services/${domain}/${service}`,
      { method: 'POST', body });
    if (!r.ok) return r;
    this.cache.at = 0; // estados cambiaron
    const after = await this.state(entityId);
    return { ok: true, entity: after.entity || null,
      label: `${entityId} → ${service}` };
  }
}
function filterDomain(list, domain) {
  if (!domain) return list;
  const domains = String(domain).split(',').map((d) => d.trim()).filter(Boolean);
  return list.filter((e) => domains.includes(e.domain));
}
