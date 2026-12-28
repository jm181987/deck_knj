import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { writeJsonAtomic } from './robustness.js';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

// Capa de IA de Deck KNJ (v0.7.0): proveedores OpenAI-compatibles.
// La clave vive SOLO en el agente: variable de entorno o data/config.json
// local del dueño (fuera de git). Nunca viaja al panel ni se loguea.
// El panel elige proveedor/modelo; el agente hace de proxy únicamente
// hacia los hosts que el dueño configuró (allowlist por construcción).

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const price = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const slug = (s, fallback) => String(s || fallback).toLowerCase()
  .replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || fallback;

export function normalizeProvider(raw, env = {}, fallbackId = 'principal') {
  if (!raw || typeof raw !== 'object') return null;
  let baseUrl;
  try {
    const u = new URL(String(raw.baseUrl || 'https://api.openai.com/v1'));
    if (!['http:', 'https:'].includes(u.protocol) || !u.hostname) return null;
    // La vista del panel muestra baseUrl: credenciales/query nunca salen.
    u.username = ''; u.password = ''; u.search = ''; u.hash = '';
    baseUrl = u.toString().replace(/\/$/, '');
  } catch { return null; }
  const apiKey = raw.apiKeyEnv ? (env[raw.apiKeyEnv] || null)
    : (raw.apiKey ? String(raw.apiKey) : null);
  return {
    id: slug(raw.id, fallbackId),
    name: String(raw.name || raw.id || fallbackId).slice(0, 60),
    baseUrl,
    host: new URL(baseUrl).host,
    model: String(raw.model || '').slice(0, 120) || null,
    apiKey: apiKey ? String(apiKey) : null,
    monthlyTokenLimit: num(raw.monthlyTokenLimit),
    monthlyRequestLimit: num(raw.monthlyRequestLimit),
    priceInputPer1M: price(raw.priceInputPer1M),
    priceOutputPer1M: price(raw.priceOutputPer1M),
    currency: String(raw.currency || 'USD').slice(0, 8),
  };
}

// Proveedores desde el entorno y/o config local del dueño:
// - Principal: DECK_AI_API_KEY + DECK_AI_BASE_URL + DECK_AI_MODEL (+DECK_AI_NAME)
// - Extra: DECK_AI_PROVIDERS_JSON = [{"id","name","baseUrl","model","apiKeyEnv",...}]
// - Local: data/config.json -> "ai": { "providers": [ ... ] } (apiKey o apiKeyEnv)
export function loadEnvProviders(env = {}) {
  const providers = [];
  const seen = new Set();
  const add = (p) => { if (p && !seen.has(p.id)) { seen.add(p.id); providers.push(p); } };
  if (env.DECK_AI_API_KEY || env.DECK_AI_BASE_URL || env.DECK_AI_MODEL) {
    add(normalizeProvider({
      id: 'principal', name: env.DECK_AI_NAME || 'Principal',
      baseUrl: env.DECK_AI_BASE_URL, model: env.DECK_AI_MODEL,
      apiKey: env.DECK_AI_API_KEY,
      monthlyTokenLimit: env.DECK_AI_MONTHLY_TOKEN_LIMIT,
      monthlyRequestLimit: env.DECK_AI_MONTHLY_REQUEST_LIMIT,
      priceInputPer1M: env.DECK_AI_PRICE_INPUT_PER_1M,
      priceOutputPer1M: env.DECK_AI_PRICE_OUTPUT_PER_1M,
      currency: env.DECK_AI_CURRENCY,
    }, env, 'principal'));
  }
  if (env.DECK_AI_PROVIDERS_JSON) {
    try {
      const list = JSON.parse(env.DECK_AI_PROVIDERS_JSON);
      if (Array.isArray(list)) list.forEach((raw, i) => add(normalizeProvider(raw, env, `proveedor-${i + 1}`)));
    } catch { /* JSON inválido: se ignora, el estado honesto lo muestra */ }
  }
  return providers;
}

export function loadLegacyProviders(env = {}, configAi = null) {
  const providers = [];
  const seen = new Set();
  for (const [i, raw] of (configAi?.providers || []).entries()) {
    const p = normalizeProvider(raw, env, `proveedor-${i + 1}`);
    if (p && !seen.has(p.id)) { seen.add(p.id); providers.push(p); }
  }
  return providers;
}

export function loadProviders(env = {}, configAi = null) {
  const providers = loadEnvProviders(env);
  const seen = new Set(providers.map((p) => p.id));
  for (const p of loadLegacyProviders(env, configAi)) {
    if (!seen.has(p.id)) { seen.add(p.id); providers.push(p); }
  }
  return providers;
}

// Vista pública: jamás la clave.
export function providerView(p) {
  return {
    id: p.id, name: p.name, baseUrl: p.baseUrl, host: p.host, model: p.model,
    configured: Boolean(p.apiKey), hasApiKey: Boolean(p.apiKey), hasModel: Boolean(p.model),
    monthlyTokenLimit: p.monthlyTokenLimit, monthlyRequestLimit: p.monthlyRequestLimit,
    priceInputPer1M: p.priceInputPer1M, priceOutputPer1M: p.priceOutputPer1M,
    currency: p.currency,
  };
}

const today = () => new Date().toISOString().slice(0, 10);
const monthOf = (date) => date.slice(0, 7);

// Herramienta que la IA puede PROPONER. Nunca se ejecuta sola: queda
// pendiente y el dueño aprueba o rechaza desde el panel.
export const AI_TOOLS = [{
  type: 'function',
  function: {
    name: 'deck_propose_action',
    description: 'Propone una acción sensible para que el dueño la apruebe desde el panel. No se ejecuta hasta que apruebe.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['open_url', 'run_action', 'webhook'] },
        label: { type: 'string', description: 'Qué querés hacer, en una frase.' },
        url: { type: 'string', description: 'URL http(s) para open_url o webhook.' },
        actionId: { type: 'string', description: 'Id de acción de la allowlist para run_action.' },
        body: { type: 'object', description: 'Cuerpo JSON opcional para webhook.' },
      },
      required: ['kind', 'label'],
    },
  },
}];


// Pronóstico/reset de cuota (v0.20.0): ritmo diario del mes, proyección
// a fin de mes, días hasta el límite y fecha de reset (1º del mes
// siguiente). Sin datos suficientes lo dice, no inventa.
export function quotaForecast(monthRows = [], {
  tokenLimit = null, requestLimit = null, usedTokens = 0, usedRequests = 0,
  now = new Date(),
} = {}) {
  const resetAt = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    .toISOString();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayOfMonth = now.getDate();
  const daysLeft = Math.max(0, daysInMonth - dayOfMonth);
  const activeDays = new Set(monthRows.map((r) => r.date)).size;
  const dailyTokens = dayOfMonth ? usedTokens / dayOfMonth : 0;
  const dailyRequests = dayOfMonth ? usedRequests / dayOfMonth : 0;
  const projectedTokens = Math.round(usedTokens + dailyTokens * daysLeft);
  const projectedRequests = Math.round(usedRequests + dailyRequests * daysLeft);
  const daysToLimit = (used, daily, limit) => {
    if (!limit || daily <= 0) return null;
    if (used >= limit) return 0;
    return Math.ceil((limit - used) / daily);
  };
  return {
    resetAt, daysLeft, activeDays,
    dailyTokens: Math.round(dailyTokens),
    dailyRequests: Math.round(dailyRequests * 10) / 10,
    projectedTokens, projectedRequests,
    projectedTokenPct: tokenLimit
      ? Math.round(projectedTokens / tokenLimit * 100) : null,
    daysToTokenLimit: daysToLimit(usedTokens, dailyTokens, tokenLimit),
    daysToRequestLimit: daysToLimit(usedRequests, dailyRequests, requestLimit),
    enoughData: activeDays >= 2,
  };
}

export class AiStore {
  constructor(dataDir, { providers = [], ratePerMin = 20, fetchImpl = null } = {}) {
    this.path = join(dataDir, 'ai-state.json');
    mkdirSync(dirname(this.path), { recursive: true });
    this.state = existsSync(this.path)
      ? JSON.parse(readFileSync(this.path, 'utf8'))
      : { usage: [], sessions: [], approvals: [], health: {} };
    this.state.usage ||= []; this.state.sessions ||= [];
    this.state.approvals ||= []; this.state.health ||= {};
    this.providers = providers;
    this.ratePerMin = ratePerMin;
    this.fetchImpl = fetchImpl || ((...a) => fetch(...a));
    this.recent = []; // timestamps para rate limit
  }
  save() { writeJsonAtomic(this.path, this.state, { mode: 0o600 }); }
  reload() {
    if (existsSync(this.path)) this.state = JSON.parse(readFileSync(this.path, 'utf8'));
    this.state.usage ||= []; this.state.sessions ||= [];
    this.state.approvals ||= []; this.state.health ||= {};
  }
  // Aislamiento por persona/dispositivo: ownerId = deviceId o 'admin'.
  // Lo legado sin dueño solo lo ve admin, nunca otro teléfono.
  owns(item, ownerId) {
    if (ownerId === 'admin') return true;
    return Boolean(ownerId) && item?.ownerId === ownerId;
  }
  deleteOwnerData(ownerId) {
    const before = this.state.sessions.length + this.state.approvals.length;
    this.state.sessions = this.state.sessions.filter((x) => x.ownerId !== ownerId);
    this.state.approvals = this.state.approvals.filter((x) => x.ownerId !== ownerId);
    const removed = before - (this.state.sessions.length + this.state.approvals.length);
    if (removed) this.save();
    return removed;
  }
  provider(id) {
    return this.providers.find((p) => p.id === id) || this.providers[0] || null;
  }
  providersView() { return this.providers.map(providerView); }
  // Configuración en caliente desde el panel (v0.22.0): reemplaza la
  // lista efectiva y/o el rate sin reiniciar ni tocar sesiones/uso.
  setProviders(providers = [], ratePerMin = undefined) {
    const seen = new Set();
    this.providers = (Array.isArray(providers) ? providers : [])
      .map((raw, i) => normalizeProvider(raw,
        raw?.apiKeyEnv && raw?.apiKey ? { [raw.apiKeyEnv]: raw.apiKey } : {},
        `proveedor-${i + 1}`))
      .filter((p) => p && !seen.has(p.id) && seen.add(p.id));
    if (ratePerMin !== undefined) this.setRatePerMin(ratePerMin);
    return this.providersView();
  }
  setRatePerMin(ratePerMin) {
    const n = Number(ratePerMin);
    this.ratePerMin = Number.isFinite(n) && n > 0 ? n : 20;
    return this.ratePerMin;
  }
  status() {
    return {
      configured: this.providers.some((p) => Boolean(p.apiKey)),
      providers: this.providersView(),
      ratePerMin: this.ratePerMin,
    };
  }

  usageSummary({ providerId = null, model = null, monthlyTokenLimit = null,
    monthlyRequestLimit = null, priceInputPer1M = null, priceOutputPer1M = null,
    currency = null } = {}) {
    const month = monthOf(today());
    const rows = this.state.usage.filter((u) =>
      (!providerId || u.providerId === providerId) && (!model || u.model === model));
    const sum = (list) => list.reduce((a, u) => ({
      requests: a.requests + u.requests, errors: a.errors + (u.errors || 0),
      promptTokens: a.promptTokens + u.promptTokens,
      completionTokens: a.completionTokens + u.completionTokens,
      totalTokens: a.totalTokens + u.totalTokens,
    }), { requests: 0, errors: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0 });
    const monthRows = rows.filter((u) => monthOf(u.date) === month);
    const m = sum(monthRows);
    const provider = providerId ? this.provider(providerId) : null;
    const tokenLimit = num(monthlyTokenLimit) || provider?.monthlyTokenLimit || null;
    const requestLimit = num(monthlyRequestLimit) || provider?.monthlyRequestLimit || null;
    const pIn = num(priceInputPer1M) || provider?.priceInputPer1M || null;
    const pOut = num(priceOutputPer1M) || provider?.priceOutputPer1M || null;
    const pct = (used, limit) => limit ? Math.round(used / limit * 100) : null;
    const tokenPct = pct(m.totalTokens, tokenLimit);
    const requestPct = pct(m.requests, requestLimit);
    const worst = Math.max(tokenPct || 0, requestPct || 0);
    return {
      month, ...m,
      tokenLimit, requestLimit, tokenPct, requestPct,
      level: worst >= 100 ? 'limit' : worst >= 80 ? 'warn' : 'ok',
      // Costo solo si el dueño cargó precios: sin inventar.
      cost: (pIn || pOut)
        ? { amount: Math.round(((m.promptTokens / 1e6) * (pIn || 0)
            + (m.completionTokens / 1e6) * (pOut || 0)) * 10000) / 10000,
            currency: currency || provider?.currency || 'USD' }
        : null,
      daily: rows.slice(-31),
      forecast: quotaForecast(monthRows, {
        tokenLimit, requestLimit,
        usedTokens: m.totalTokens, usedRequests: m.requests,
      }),
    };
  }

  recordUsage(providerId, model, usage, isError = false) {
    const date = today();
    let row = this.state.usage.find((u) =>
      u.date === date && u.providerId === providerId && u.model === model);
    if (!row) {
      row = { date, providerId, model, requests: 0, errors: 0,
        promptTokens: 0, completionTokens: 0, totalTokens: 0 };
      this.state.usage.push(row);
    }
    row.requests += 1;
    if (isError) row.errors += 1;
    row.promptTokens += usage?.prompt_tokens || 0;
    row.completionTokens += usage?.completion_tokens || 0;
    row.totalTokens += usage?.total_tokens
      || ((usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0));
    this.state.usage = this.state.usage.slice(-400);
    this.save();
  }

  rateLimited(now = Date.now()) {
    this.recent = this.recent.filter((t) => now - t < 60000);
    if (this.recent.length >= this.ratePerMin) return true;
    this.recent.push(now);
    return false;
  }

  sessionsView(ownerId = 'admin') {
    return this.state.sessions.filter((s) => this.owns(s, ownerId)).map((s) => ({
      id: s.id, name: s.name, providerId: s.providerId, model: s.model,
      messages: s.messages.length, createdAt: s.createdAt, updatedAt: s.updatedAt,
      last: s.messages.filter((m) => m.role !== 'system').at(-1)?.content?.slice(0, 120) || '',
    })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  getSession(id, ownerId = 'admin') {
    const s = this.state.sessions.find((x) => x.id === id) || null;
    return s && this.owns(s, ownerId) ? s : null;
  }
  deleteSession(id, ownerId = 'admin') {
    if (!this.getSession(id, ownerId)) return false;
    const before = this.state.sessions.length;
    this.state.sessions = this.state.sessions.filter((s) => s.id !== id);
    if (this.state.sessions.length !== before) { this.save(); return true; }
    return false;
  }
  renameSession(id, name, ownerId = 'admin') {
    const s = this.getSession(id, ownerId);
    if (!s) return false;
    s.name = String(name || s.name).slice(0, 80);
    s.updatedAt = new Date().toISOString();
    this.save();
    return true;
  }

  approvalsView(ownerId = 'admin') {
    return this.state.approvals.filter((a) => this.owns(a, ownerId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  proposeApproval(payload, ownerId = 'admin') {
    const approval = {
      id: randomBytes(6).toString('hex'),
      kind: payload.kind, label: String(payload.label || 'Acción propuesta').slice(0, 200),
      url: payload.url ? String(payload.url).slice(0, 500) : null,
      actionId: payload.actionId ? String(payload.actionId).slice(0, 80) : null,
      ruleId: payload.ruleId ? String(payload.ruleId).slice(0, 80) : null,
      body: payload.body && typeof payload.body === 'object' ? payload.body : null,
      ownerId: ownerId || 'admin',
      status: 'pending', createdAt: new Date().toISOString(),
      decidedAt: null, result: null,
    };
    this.state.approvals.push(approval);
    this.state.approvals = this.state.approvals.slice(-100);
    this.save();
    return approval;
  }

  // Prueba de proveedores sin guardar estado: la usa el test de
  // conexiones con una lista candidata y health() con la efectiva.
  async testProviders(providers = this.providers) {
    const out = [];
    for (const p of providers || []) {
      if (!p.apiKey) {
        out.push({ providerId: p.id, name: p.name, configured: false,
          ok: false, code: 'sin-clave', error: 'Sin clave configurada en el agente',
          latencyMs: null, checkedAt: new Date().toISOString() });
        continue;
      }
      const started = Date.now();
      let entry;
      try {
        const res = await this.fetchImpl(`${p.baseUrl}/models`, {
          headers: { Authorization: `Bearer ${p.apiKey}` },
          signal: AbortSignal.timeout(10000),
        });
        entry = { providerId: p.id, name: p.name, configured: true,
          ok: res.ok, code: res.ok ? 'ok' : `HTTP_${res.status}`,
          error: res.ok ? null : `El proveedor respondió HTTP ${res.status}`,
          latencyMs: Date.now() - started, checkedAt: new Date().toISOString() };
      } catch (e) {
        entry = { providerId: p.id, name: p.name, configured: true, ok: false,
          code: e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'red',
          error: 'No se pudo conectar con el proveedor',
          latencyMs: Date.now() - started, checkedAt: new Date().toISOString() };
      }
      out.push(entry);
    }
    return out;
  }

  async health(providerId = null) {
    const list = providerId ? [this.provider(providerId)].filter(Boolean) : this.providers;
    const out = await this.testProviders(list);
    for (const entry of out) this.state.health[entry.providerId] = entry;
    this.save();
    return out;
  }

  async chat({ providerId = null, model = null, sessionId = null, sessionName = null,
    message, system = null, monthlyTokenLimit = null, monthlyRequestLimit = null,
    ownerId = 'admin' } = {}) {
    const provider = this.provider(providerId);
    if (!provider || !provider.apiKey) {
      return { ok: false, code: 'sin-clave',
        error: 'Sin clave configurada en el agente. Cargá DECK_AI_API_KEY (y DECK_AI_MODEL) en el entorno del agente o en Coolify.' };
    }
    const useModel = String(model || provider.model || '').slice(0, 120);
    if (!useModel) {
      return { ok: false, code: 'sin-modelo',
        error: 'Sin modelo configurado. Cargá DECK_AI_MODEL o elegí un modelo en el widget.' };
    }
    const text = String(message || '').trim().slice(0, 4000);
    if (!text) return { ok: false, code: 'vacio', error: 'Mensaje vacío.' };
    const usageBefore = this.usageSummary({ providerId: provider.id, model: useModel,
      monthlyTokenLimit, monthlyRequestLimit });
    if (usageBefore.level === 'limit') {
      return { ok: false, code: 'cuota',
        error: 'Cuota mensual alcanzada según el límite configurado. Subí el límite en el widget o esperá al mes que viene.',
        usage: usageBefore };
    }
    if (this.rateLimited()) {
      return { ok: false, code: 'rate-limit',
        error: 'Demasiados pedidos seguidos. Esperá un minuto.' };
    }
    let session = sessionId ? this.getSession(sessionId, ownerId) : null;
    if (!session) {
      session = { id: randomBytes(6).toString('hex'),
        name: String(sessionName || text.slice(0, 40) || 'Sesión').slice(0, 80),
        ownerId: ownerId || 'admin', providerId: provider.id, model: useModel, messages: [],
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      this.state.sessions.push(session);
    }
    session.providerId = provider.id; session.model = useModel;
    session.messages.push({ role: 'user', content: text, at: new Date().toISOString() });
    const history = session.messages.slice(-12)
      .map(({ role, content }) => ({ role, content }));
    const messages = [
      ...(system ? [{ role: 'system', content: String(system).slice(0, 2000) }] : []),
      ...history,
    ];
    const started = Date.now();
    let data;
    try {
      const res = await this.fetchImpl(`${provider.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json',
          Authorization: `Bearer ${provider.apiKey}` },
        body: JSON.stringify({ model: useModel, messages, tools: AI_TOOLS }),
        signal: AbortSignal.timeout(60000),
      });
      data = await res.json().catch(() => null);
      if (!res.ok) {
        this.recordUsage(provider.id, useModel, data?.usage, true);
        this.state.health[provider.id] = { providerId: provider.id, name: provider.name,
          configured: true, ok: false, code: `HTTP_${res.status}`,
          error: `El proveedor respondió HTTP ${res.status}`,
          latencyMs: Date.now() - started, checkedAt: new Date().toISOString() };
        this.save();
        return { ok: false, code: `HTTP_${res.status}`,
          error: `El proveedor respondió HTTP ${res.status}. Revisá clave, modelo y saldo.`,
          sessionId: session.id };
      }
    } catch (e) {
      this.recordUsage(provider.id, useModel, null, true);
      return { ok: false,
        code: e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'red',
        error: 'No se pudo conectar con el proveedor de IA.',
        sessionId: session.id };
    }
    const choice = data?.choices?.[0]?.message || {};
    const reply = String(choice.content || '').slice(0, 8000);
    const proposals = [];
    for (const call of choice.tool_calls || []) {
      if (call?.function?.name !== 'deck_propose_action') continue;
      let args = {};
      try { args = JSON.parse(call.function.arguments || '{}'); } catch { args = {}; }
      if (['open_url', 'run_action', 'webhook'].includes(args.kind)) {
        proposals.push(this.proposeApproval(args, ownerId));
      }
    }
    session.messages.push({ role: 'assistant',
      content: reply || (proposals.length ? 'Propuse una acción para tu aprobación.' : ''),
      at: new Date().toISOString() });
    session.messages = session.messages.slice(-60);
    session.updatedAt = new Date().toISOString();
    this.state.health[provider.id] = { providerId: provider.id, name: provider.name,
      configured: true, ok: true, code: 'ok', error: null,
      latencyMs: Date.now() - started, checkedAt: new Date().toISOString() };
    this.recordUsage(provider.id, useModel, data?.usage, false);
    this.save();
    return { ok: true, sessionId: session.id, sessionName: session.name,
      providerId: provider.id, providerName: provider.name, model: useModel,
      reply, proposals,
      usage: this.usageSummary({ providerId: provider.id, model: useModel,
        monthlyTokenLimit, monthlyRequestLimit }) };
  }

  // Aprobar/rechazar: la ejecución la hace el agente con callbacks del
  // dueño (allowlist de acciones, webhook con host permitido, abrir URL
  // en el teléfono). Nada se ejecuta sin esta decisión.
  async decideApproval(id, decision, executors = {}, ownerId = 'admin') {
    const approval = this.state.approvals.find((a) => a.id === id && this.owns(a, ownerId));
    if (!approval) return { ok: false, error: 'Aprobación desconocida.' };
    if (approval.status !== 'pending') {
      return { ok: false, error: `Ya fue ${approval.status === 'approved' ? 'aprobada' : 'rechazada'}.` };
    }
    approval.decidedAt = new Date().toISOString();
    if (decision !== 'approve') {
      approval.status = 'rejected';
      approval.result = 'Rechazada por el dueño. No se ejecutó nada.';
      this.save();
      return { ok: true, approval };
    }
    approval.status = 'approved';
    try {
      const run = executors[approval.kind];
      const result = run ? await run(approval) : { ok: false, error: 'Sin ejecutor para esta acción.' };
      approval.result = result.ok ? (result.label || 'Ejecutada.') : `No se pudo: ${result.error}`;
      approval.openUrl = result.openUrl || null;
    } catch (e) {
      approval.result = `No se pudo: ${e.message}`;
    }
    this.save();
    return { ok: true, approval };
  }
}

export const AI_ENV_VARS = [
  ['DECK_AI_API_KEY', 'Clave del proveedor principal (solo en el agente/Coolify).'],
  ['DECK_AI_BASE_URL', 'URL base OpenAI-compatible. Default https://api.openai.com/v1'],
  ['DECK_AI_MODEL', 'Modelo principal, ej. gpt-4o-mini o el de tu proveedor.'],
  ['DECK_AI_NAME', 'Nombre visible del proveedor principal (opcional).'],
  ['DECK_AI_MONTHLY_TOKEN_LIMIT', 'Límite mensual de tokens (opcional, avisa 80/100%).'],
  ['DECK_AI_MONTHLY_REQUEST_LIMIT', 'Límite mensual de pedidos (opcional).'],
  ['DECK_AI_PRICE_INPUT_PER_1M', 'Precio por 1M tokens de entrada (opcional, para costo estimado).'],
  ['DECK_AI_PRICE_OUTPUT_PER_1M', 'Precio por 1M tokens de salida (opcional).'],
  ['DECK_AI_PROVIDERS_JSON', 'Proveedores extra en JSON con apiKeyEnv (la clave va en otra variable).'],
  ['DECK_AI_RATE_PER_MIN', 'Máximo de pedidos de chat por minuto (default 20).'],
];
