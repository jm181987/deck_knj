// Estado KNJ configurable (v0.10.0): CRM/prospección no tienen endpoint
// público seguro conocido, así que el dueño apunta el agente a un JSON
// de estado propio (bots, leads, respuestas…) con URL + token SOLO en
// el agente (DECK_KNJ_STATUS_URL / DECK_KNJ_STATUS_TOKEN). El panel
// recibe un resumen saneado: nunca el token ni el JSON crudo completo.

export function loadKnjStatusConfig(env = {}, configKnj = null) {
  const raw = env.DECK_KNJ_STATUS_URL || configKnj?.statusUrl || null;
  if (!raw) return null;
  let url;
  try { url = new URL(String(raw)); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  return {
    url: url.toString(),
    host: url.host,
    token: env.DECK_KNJ_STATUS_TOKEN
      || (configKnj?.statusTokenEnv ? env[configKnj.statusTokenEnv] : null)
      || configKnj?.statusToken || null,
  };
}
export const KNJ_ENV_VARS = [
  ['DECK_KNJ_STATUS_URL', 'URL de tu JSON de estado KNJ (CRM/prospección/bots), ej. https://…/estado.json. Solo en el agente.'],
  ['DECK_KNJ_STATUS_TOKEN', 'Token Bearer para ese JSON, si lo pide. Nunca va al panel.'],
];

// Resumen seguro: escalares de primer nivel y conteos de arrays/objetos
// conocidos, con etiquetas cortas. Nada de strings largos ni secretos.
export function summarizeKnjStatus(data) {
  const out = [];
  if (!data || typeof data !== 'object') return out;
  const push = (label, value) => {
    if (out.length >= 12) return;
    out.push({ label: String(label).slice(0, 40), value });
  };
  for (const [key, value] of Object.entries(data)) {
    if (/token|secret|password|clave|key/i.test(key)) continue;
    if (typeof value === 'number' && Number.isFinite(value)) push(key, value);
    else if (typeof value === 'boolean') push(key, value ? 'sí' : 'no');
    else if (typeof value === 'string' && value.length <= 40) push(key, value);
    else if (Array.isArray(value)) push(key, value.length);
    else if (value && typeof value === 'object') {
      for (const [k2, v2] of Object.entries(value)) {
        if (/token|secret|password|clave|key/i.test(k2)) continue;
        if (typeof v2 === 'number' && Number.isFinite(v2)) push(`${key}.${k2}`, v2);
        else if (Array.isArray(v2)) push(`${key}.${k2}`, v2.length);
      }
    }
  }
  return out;
}

export class KnjStatus {
  constructor(config, { fetchImpl = null } = {}) {
    this.config = config;
    this.fetchImpl = fetchImpl || ((...a) => fetch(...a));
    this.cache = { at: 0, value: null };
  }
  get configured() { return Boolean(this.config?.url); }
  setConfig(config) {
    this.config = config;
    this.cache = { at: 0, value: null };
    return this.status();
  }
  status() {
    if (!this.config) {
      return { configured: false,
        error: 'Sin estado KNJ configurado. Cargá DECK_KNJ_STATUS_URL (y DECK_KNJ_STATUS_TOKEN si tu JSON lo pide) en el agente.' };
    }
    return { configured: true, host: this.config.host,
      hasToken: Boolean(this.config.token) };
  }
  async state({ refresh = false } = {}) {
    if (!this.configured) return { ok: false, configured: false, error: this.status().error };
    if (!refresh && this.cache.value && Date.now() - this.cache.at < 30_000) {
      return this.cache.value;
    }
    try {
      const res = await this.fetchImpl(this.config.url, {
        headers: {
          Accept: 'application/json',
          ...(this.config.token
            ? { Authorization: `Bearer ${this.config.token}` } : {}),
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        return { ok: false, configured: true, host: this.config.host,
          error: `Tu JSON de estado respondió HTTP ${res.status}.` };
      }
      const data = await res.json();
      const value = { ok: true, configured: true, host: this.config.host,
        items: summarizeKnjStatus(data), at: new Date().toISOString() };
      this.cache = { at: Date.now(), value };
      return value;
    } catch {
      return { ok: false, configured: true, host: this.config.host,
        error: 'No pude leer tu JSON de estado KNJ.' };
    }
  }
  // Prueba sin exponer el JSON crudo: solo host y resumen saneado.
  async test() {
    const started = Date.now();
    const state = await this.state({ refresh: true });
    return {
      ok: Boolean(state.ok), configured: Boolean(state.configured),
      host: state.host || this.config?.host || null,
      hasToken: Boolean(this.config?.token),
      items: state.items || [],
      code: state.ok ? 'ok' : (state.configured ? 'error' : 'sin-configurar'),
      error: state.ok ? null : state.error,
      latencyMs: Date.now() - started,
      checkedAt: new Date().toISOString(),
    };
  }
}
