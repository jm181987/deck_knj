import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { writeJsonAtomic } from './robustness.js';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

// Automatización Deck KNJ (v0.8.0): reglas en el agente, persistidas en
// data/automation.json (sin SQL). Disparadores: hora (cron simple de 5
// campos), webhook entrante con secreto por regla, umbral de stat de
// PC/dispositivo, cuota IA 80/100 y sitio caído. Acciones: acción de la
// allowlist, webhook saliente a host permitido por el dueño, notificación
// al panel (SSE), cambiar página del panel, publicar MQTT, llamar a Home
// Assistant o registrar evento. Las sensibles pueden exigir aprobación
// reusando las aprobaciones de la fase 4.

export const TRIGGER_TYPES = ['schedule', 'webhook', 'stat', 'ai-quota', 'site'];
export const ACTION_TYPES = ['action', 'webhook', 'notify', 'page', 'mqtt', 'ha', 'log'];
export const STAT_METRICS = [
  'cpu.percent', 'ram.usedPercent', 'disk.usedPercent', 'temperature.celsius',
  'pcBattery.percent', 'gpu.percent', 'load1',
  'device.battery', 'device.storagePercent',
];

// Cron simple: minuto hora día-mes mes día-semana. Soporta *, */n, a-b,
// a,b,c. Día-semana 0-7 (0 y 7 = domingo). Sin segundos ni @daily.
function cronField(spec, min, max) {
  const values = new Set();
  for (const part of String(spec).split(',')) {
    const m = part.match(/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/);
    if (!m) return null;
    const step = m[2] ? Number(m[2]) : 1;
    if (step < 1) return null;
    let lo = min, hi = max;
    if (m[1] !== '*') {
      const [a, b] = m[1].split('-').map(Number);
      lo = a; hi = b ?? a;
    }
    if (lo < min || hi > max || lo > hi) return null;
    for (let v = lo; v <= hi; v += step) values.add(v);
  }
  return values;
}
export function parseCron(expr) {
  const fields = String(expr || '').trim().split(/\s+/);
  if (fields.length !== 5) return null;
  const ranges = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
  const sets = fields.map((f, i) => cronField(f, ranges[i][0], ranges[i][1]));
  if (sets.some((s) => !s)) return null;
  if (sets[4].has(7)) { sets[4].add(0); sets[4].delete(7); }
  return sets;
}
export function cronMatches(expr, date = new Date()) {
  const sets = Array.isArray(expr) ? expr : parseCron(expr);
  if (!sets) return false;
  return sets[0].has(date.getMinutes()) && sets[1].has(date.getHours())
    && sets[2].has(date.getDate()) && sets[3].has(date.getMonth() + 1)
    && sets[4].has(date.getDay());
}
const minuteKey = (d) => d.toISOString().slice(0, 16);

const str = (v, max = 200) => String(v ?? '').slice(0, max);
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function normalizeRule(raw = {}) {
  const errors = [];
  const trigger = raw.trigger || {};
  const action = raw.action || {};
  if (!TRIGGER_TYPES.includes(trigger.type)) errors.push('trigger.type inválido');
  if (!ACTION_TYPES.includes(action.type)) errors.push('action.type inválido');
  if (trigger.type === 'schedule' && !parseCron(trigger.cron)) {
    errors.push('cron inválido: usá 5 campos, ej. "0 9 * * 1-5"');
  }
  if (trigger.type === 'stat') {
    if (!STAT_METRICS.includes(trigger.metric)) errors.push('metric desconocida');
    if (!['>', '>=', '<', '<='].includes(trigger.operator || '>')) errors.push('operator inválido');
    if (num(trigger.threshold) === null) errors.push('threshold debe ser un número');
  }
  if (trigger.type === 'ai-quota' && ![80, 100].includes(Number(trigger.threshold))) {
    errors.push('cuota IA: threshold debe ser 80 o 100');
  }
  if (trigger.type === 'site' && !/^https?:\/\//.test(trigger.url || '')) {
    errors.push('site: falta URL http(s)');
  }
  if (action.type === 'action' && !action.actionId) errors.push('action: falta actionId');
  if (action.type === 'webhook' && !/^https?:\/\//.test(action.url || '')) {
    errors.push('webhook saliente: falta URL http(s)');
  }
  if (action.type === 'mqtt' && !action.topic) errors.push('mqtt: falta topic');
  if (action.type === 'ha' && (!action.entityId || !action.service)) {
    errors.push('ha: faltan entityId y service');
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    rule: {
      id: raw.id && /^[a-zA-Z0-9_-]+$/.test(raw.id) ? raw.id
        : randomBytes(6).toString('hex'),
      name: str(raw.name || 'Regla sin nombre', 80),
      enabled: raw.enabled !== false,
      requiresApproval: Boolean(raw.requiresApproval),
      cooldownSec: Math.max(0, Math.min(86400, num(raw.cooldownSec) ?? 300)),
      trigger: {
        type: trigger.type,
        cron: trigger.cron ? str(trigger.cron, 60) : null,
        // Secreto del webhook entrante: lo genera el agente si no viene.
        secret: trigger.type === 'webhook'
          ? str(trigger.secret || randomBytes(18).toString('base64url'), 80) : null,
        metric: trigger.metric || null,
        operator: trigger.operator || '>',
        threshold: num(trigger.threshold),
        providerId: trigger.providerId ? str(trigger.providerId, 40) : null,
        url: trigger.url ? str(trigger.url, 500) : null,
      },
      action: {
        type: action.type,
        actionId: action.actionId ? str(action.actionId, 80) : null,
        url: action.url ? str(action.url, 500) : null,
        body: action.body && typeof action.body === 'object' ? action.body : null,
        message: action.message ? str(action.message, 300) : null,
        page: action.page ? str(action.page, 80) : null,
        topic: action.topic ? str(action.topic, 200) : null,
        payload: action.payload != null ? str(action.payload, 1000) : null,
        entityId: action.entityId ? str(action.entityId, 120) : null,
        service: action.service ? str(action.service, 40) : null,
      },
      createdAt: raw.createdAt || new Date().toISOString(),
      lastFiredAt: raw.lastFiredAt || null,
      lastState: raw.lastState ?? null, // borde de umbral/sitio/cuota
      lastMinute: raw.lastMinute || null,
    },
  };
}

// Vista para el panel (dispositivo): sin secreto de webhook.
export const ruleView = (rule, { admin = false } = {}) => ({
  ...rule,
  trigger: { ...rule.trigger, secret: admin ? rule.trigger.secret : undefined },
});

export class AutomationStore {
  constructor(dataDir, {
    executors = {}, // {action, webhook, notify, page, mqtt, ha, proposeApproval}
    statsProvider = null, // async () => stats de PC
    aiUsageProvider = null, // ({providerId}) => usageSummary
    fetchImpl = null,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    webhookHosts = [], // hosts permitidos para webhook saliente
    isPrivateHost = () => false,
  } = {}) {
    this.path = join(dataDir, 'automation.json');
    mkdirSync(dirname(this.path), { recursive: true });
    this.state = existsSync(this.path)
      ? JSON.parse(readFileSync(this.path, 'utf8'))
      : { rules: [], history: [], notifications: [] };
    this.state.rules ||= [];
    this.state.history ||= [];
    // Notificaciones persistentes con leído/no leído (v0.9.0), separadas
    // del historial. Migración única desde history kind=notify: entran
    // como leídas para que el contador no salte al actualizar.
    if (!Array.isArray(this.state.notifications)) {
      this.state.notifications = this.state.history
        .filter((h) => h.kind === 'notify')
        .map((h) => ({
          id: randomBytes(6).toString('hex'),
          at: h.at || new Date().toISOString(),
          title: h.ruleName || 'Notificación',
          message: h.message || h.detail || '',
          ruleId: h.ruleId || null,
          read: true,
        }))
        .slice(-200);
      this.save();
    }
    this.executors = executors;
    this.statsProvider = statsProvider;
    this.aiUsageProvider = aiUsageProvider;
    this.fetchImpl = fetchImpl || ((...a) => fetch(...a));
    this.sleep = sleep;
    this.webhookHosts = webhookHosts;
    this.isPrivateHost = isPrivateHost;
    this.deviceReports = new Map(); // deviceId -> último reporte (aislado)
    this.deviceReport = null; // compat: reporte más reciente
    this.timer = null;
    this.siteCache = new Map();
  }
  save() { writeJsonAtomic(this.path, this.state, { mode: 0o600 }); }
  setWebhookHosts(hosts = []) {
    this.webhookHosts = [...new Set((Array.isArray(hosts) ? hosts : [])
      .map((h) => String(h || '').trim().toLowerCase()).filter(Boolean))];
    return [...this.webhookHosts];
  }
  reload() {
    if (existsSync(this.path)) this.state = JSON.parse(readFileSync(this.path, 'utf8'));
    this.state.rules ||= []; this.state.history ||= [];
    if (!Array.isArray(this.state.notifications)) this.state.notifications = [];
  }
  rules() { return this.state.rules; }
  rule(id) { return this.state.rules.find((r) => r.id === id) || null; }
  history(limit = 50) { return this.state.history.slice(-limit).reverse(); }
  // Más nuevas primero, como el historial.
  // Leído por dispositivo: que un teléfono lea no marca leído en otro.
  isReadFor(n, ownerId = 'admin') {
    if (ownerId === 'admin') return Boolean(n.read);
    return Array.isArray(n.readBy) && n.readBy.includes(ownerId);
  }
  notifications(limit = 30, ownerId = 'admin') {
    return this.state.notifications.slice(-limit).reverse()
      .map((n) => ({ ...n, read: this.isReadFor(n, ownerId) }));
  }
  unreadCount(ownerId = 'admin') {
    return this.state.notifications.filter((n) => !this.isReadFor(n, ownerId)).length;
  }
  addNotification({ title, message, ruleId = null } = {}) {
    const notification = {
      id: randomBytes(6).toString('hex'),
      at: new Date().toISOString(),
      title: str(title || 'Notificación', 120),
      message: str(message || '', 500),
      ruleId: ruleId || null,
      read: false, readBy: [],
    };
    this.state.notifications.push(notification);
    this.state.notifications = this.state.notifications.slice(-200);
    this.save();
    return { ...notification };
  }
  markNotificationRead(id, ownerId = 'admin') {
    const notification = this.state.notifications.find((n) => n.id === id);
    if (!notification) return false;
    if (ownerId === 'admin') {
      if (!notification.read) { notification.read = true; this.save(); }
    } else {
      notification.readBy = Array.isArray(notification.readBy) ? notification.readBy : [];
      if (!notification.readBy.includes(ownerId)) {
        notification.readBy.push(ownerId); this.save();
      }
    }
    return true;
  }
  markAllNotificationsRead(ownerId = 'admin') {
    let marked = 0;
    for (const n of this.state.notifications) {
      if (!this.isReadFor(n, ownerId)) {
        if (ownerId === 'admin') n.read = true;
        else {
          n.readBy = Array.isArray(n.readBy) ? n.readBy : [];
          n.readBy.push(ownerId);
        }
        marked += 1;
      }
    }
    if (marked) this.save();
    return marked;
  }
  forgetDevice(deviceId) {
    this.deviceReports.delete(deviceId);
    if (this.deviceReport?.deviceId === deviceId) {
      this.deviceReport = [...this.deviceReports.values()]
        .sort((a, b) => b.at.localeCompare(a.at))[0] || null;
    }
    let changed = false;
    for (const n of this.state.notifications) {
      if (Array.isArray(n.readBy) && n.readBy.includes(deviceId)) {
        n.readBy = n.readBy.filter((x) => x !== deviceId); changed = true;
      }
    }
    if (changed) this.save();
  }
  addRule(raw) {
    const { ok, rule, errors } = normalizeRule(raw);
    if (!ok) return { ok: false, errors };
    this.state.rules.push(rule);
    this.save();
    return { ok: true, rule };
  }
  updateRule(id, raw) {
    const current = this.rule(id);
    if (!current) return { ok: false, errors: ['Regla desconocida'] };
    const merged = {
      ...current, ...raw, id,
      trigger: { ...current.trigger, ...(raw.trigger || {}) },
      action: { ...current.action, ...(raw.action || {}) },
      createdAt: current.createdAt,
      lastFiredAt: current.lastFiredAt, lastState: current.lastState,
      lastMinute: current.lastMinute,
    };
    const { ok, rule, errors } = normalizeRule(merged);
    if (!ok) return { ok: false, errors };
    this.state.rules = this.state.rules.map((r) => (r.id === id ? rule : r));
    this.save();
    return { ok: true, rule };
  }
  deleteRule(id) {
    const before = this.state.rules.length;
    this.state.rules = this.state.rules.filter((r) => r.id !== id);
    if (this.state.rules.length !== before) { this.save(); return true; }
    return false;
  }
  record(entry) {
    this.state.history.push({ at: new Date().toISOString(), ...entry });
    this.state.history = this.state.history.slice(-200);
    this.save();
  }
  reportDevice(report = {}, deviceId = 'admin') {
    const entry = {
      deviceId,
      battery: num(report.battery), charging: Boolean(report.charging),
      storagePercent: num(report.storagePercent),
      online: report.online !== false,
      at: new Date().toISOString(),
    };
    this.deviceReports.set(deviceId, entry);
    this.deviceReport = entry;
    return entry;
  }
  metricValue(metric, stats) {
    if (!stats && !metric.startsWith('device.')) return null;
    switch (metric) {
      case 'cpu.percent': return stats?.cpu?.percent ?? null;
      case 'ram.usedPercent': return stats?.ram?.usedPercent ?? null;
      case 'disk.usedPercent': return stats?.disk?.usedPercent ?? null;
      case 'temperature.celsius': return stats?.temperature?.celsius ?? null;
      case 'pcBattery.percent': return stats?.pcBattery?.percent ?? null;
      case 'gpu.percent': return stats?.gpu?.percent ?? null;
      case 'load1': return stats?.system?.load?.[0] ?? null;
      case 'device.battery': return this.deviceReport?.battery ?? null;
      case 'device.storagePercent': return this.deviceReport?.storagePercent ?? null;
      default: return null;
    }
  }
  compare(value, operator, threshold) {
    if (value === null || value === undefined) return null;
    switch (operator) {
      case '>': return value > threshold;
      case '>=': return value >= threshold;
      case '<': return value < threshold;
      case '<=': return value <= threshold;
      default: return null;
    }
  }
  cooldownOk(rule, now) {
    if (!rule.lastFiredAt) return true;
    return now - Date.parse(rule.lastFiredAt) >= rule.cooldownSec * 1000;
  }

  // Webhook saliente: solo hosts permitidos por el dueño + reintento acotado.
  async sendWebhook(url, body) {
    let parsed;
    try { parsed = new URL(url); } catch { parsed = null; }
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      return { ok: false, error: 'URL de webhook inválida.' };
    }
    if (!this.webhookHosts.includes(parsed.host)) {
      return { ok: false,
        error: `Host ${parsed.host} no permitido. Agregalo a DECK_WEBHOOK_HOSTS en el agente.` };
    }
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await this.fetchImpl(parsed, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body || {}),
          signal: AbortSignal.timeout(10000),
        });
        if (res.ok) return { ok: true, label: `Webhook enviado (HTTP ${res.status}, intento ${attempt}).` };
        lastError = `HTTP ${res.status}`;
        if (res.status < 500) break; // 4xx no se reintenta
      } catch (e) {
        lastError = e.name === 'TimeoutError' || e.name === 'AbortError'
          ? 'timeout' : 'error de red';
      }
      if (attempt < 3) await this.sleep(500 * attempt);
    }
    return { ok: false, error: `Webhook falló tras reintentos: ${lastError}.` };
  }

  async executeAction(rule, context = {}) {
    const a = rule.action;
    const ex = this.executors;
    switch (a.type) {
      case 'action':
        return ex.action ? ex.action(a.actionId)
          : { ok: false, error: 'Sin ejecutor de acciones.' };
      case 'webhook':
        return this.sendWebhook(a.url,
          a.body || { source: 'deck-knj', rule: rule.name, ...context });
      case 'notify': {
        const message = a.message || `Regla «${rule.name}» disparada.`;
        const notification = this.addNotification({
          title: rule.name, message, ruleId: rule.id,
        });
        ex.notify?.({ ...notification, unread: this.unreadCount() });
        return { ok: true, label: `Notificación: ${message}`,
          notify: message, notificationId: notification.id };
      }
      case 'page':
        ex.page?.({ page: a.page, ruleId: rule.id });
        return { ok: true, label: `Panel a la página «${a.page}».` };
      case 'mqtt':
        return ex.mqtt ? ex.mqtt(a.topic, a.payload ?? '')
          : { ok: false, error: 'MQTT no configurado en el agente.' };
      case 'ha':
        return ex.ha ? ex.ha(a.entityId, a.service, {})
          : { ok: false, error: 'Home Assistant no configurado en el agente.' };
      case 'log':
        return { ok: true, label: a.message || `Evento de la regla «${rule.name}».` };
      default:
        return { ok: false, error: `Acción desconocida: ${a.type}` };
    }
  }

  // Dispara una regla (con aprobación si la pide). Devuelve el resultado.
  async fire(rule, reason, context = {}, { force = false } = {}) {
    const now = Date.now();
    if (!force && !this.cooldownOk(rule, now)) {
      return { ok: false, skipped: 'cooldown', ruleId: rule.id };
    }
    rule.lastFiredAt = new Date(now).toISOString();
    if (rule.requiresApproval && this.executors.proposeApproval) {
      const approval = this.executors.proposeApproval({
        kind: 'automation',
        label: `Regla «${rule.name}»: ${describeAction(rule.action)}`,
        ruleId: rule.id,
        body: { reason, context },
      });
      this.record({ ruleId: rule.id, ruleName: rule.name, kind: 'approval',
        reason, ok: true, detail: 'Esperando aprobación en el panel.' });
      this.save();
      return { ok: true, pendingApproval: true, approvalId: approval.id, ruleId: rule.id };
    }
    const result = await this.executeAction(rule, context);
    this.record({
      ruleId: rule.id, ruleName: rule.name,
      kind: rule.action.type === 'notify' ? 'notify' : 'action',
      reason, ok: Boolean(result.ok),
      detail: result.ok ? (result.label || 'OK') : (result.error || 'Error'),
      message: result.notify || null,
    });
    this.save();
    return { ...result, ruleId: rule.id };
  }

  // Ejecuta la acción de una regla ya aprobada (callback de aprobaciones).
  async executeApproved(ruleId, context = {}) {
    const rule = this.rule(ruleId);
    if (!rule) return { ok: false, error: 'La regla ya no existe.' };
    const result = await this.executeAction(rule, context);
    this.record({
      ruleId: rule.id, ruleName: rule.name,
      kind: rule.action.type === 'notify' ? 'notify' : 'action',
      reason: 'aprobada', ok: Boolean(result.ok),
      detail: result.ok ? (result.label || 'OK') : (result.error || 'Error'),
      message: result.notify || null,
    });
    this.save();
    return result;
  }

  async siteDown(url) {
    const cached = this.siteCache.get(url);
    if (cached && Date.now() - cached.at < 60000) return cached.down;
    let down;
    try {
      const res = await this.fetchImpl(url, {
        redirect: 'follow', signal: AbortSignal.timeout(8000),
        headers: { 'User-Agent': 'DeckKNJ/0.9 (+https://deck.knjpro.site)' },
      });
      down = res.status >= 500;
    } catch { down = true; }
    this.siteCache.set(url, { at: Date.now(), down });
    return down;
  }

  // Un ciclo de evaluación. En producción corre cada 15 s; en tests se
  // llama a mano con fecha/stats inyectados.
  async tick(now = new Date()) {
    const fired = [];
    let stats = null, statsLoaded = false;
    for (const rule of this.state.rules) {
      if (!rule.enabled) continue;
      const t = rule.trigger;
      try {
        if (t.type === 'schedule') {
          const key = minuteKey(now);
          if (cronMatches(t.cron, now) && rule.lastMinute !== key) {
            rule.lastMinute = key;
            fired.push(await this.fire(rule, `horario ${t.cron}`));
          }
        } else if (t.type === 'stat') {
          if (!statsLoaded && !t.metric.startsWith('device.')) {
            stats = this.statsProvider ? await this.statsProvider() : null;
            statsLoaded = true;
          }
          const value = this.metricValue(t.metric, stats);
          const state = this.compare(value, t.operator, t.threshold);
          if (state === null) continue;
          const was = rule.lastState === true;
          rule.lastState = state;
          if (state && !was) {
            fired.push(await this.fire(rule,
              `${t.metric} ${t.operator} ${t.threshold} (ahora ${value})`,
              { metric: t.metric, value }));
          }
        } else if (t.type === 'ai-quota') {
          if (!this.aiUsageProvider) continue;
          const usage = this.aiUsageProvider({ providerId: t.providerId });
          const pct = Math.max(usage?.tokenPct || 0, usage?.requestPct || 0);
          const state = pct >= t.threshold;
          const was = rule.lastState === true;
          rule.lastState = state;
          if (state && !was) {
            fired.push(await this.fire(rule,
              `cuota IA al ${pct}% (umbral ${t.threshold}%)`, { pct }));
          }
        } else if (t.type === 'site') {
          const down = await this.siteDown(t.url);
          const was = rule.lastState === true;
          rule.lastState = down;
          if (down && !was) {
            fired.push(await this.fire(rule, `sitio caído: ${t.url}`, { url: t.url }));
          }
        }
        // webhook: se dispara por HTTP, no por tick.
      } catch (e) {
        this.record({ ruleId: rule.id, ruleName: rule.name, kind: 'error',
          reason: t.type, ok: false, detail: e.message });
      }
    }
    this.save();
    return fired;
  }
  start(intervalMs = 15000) {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch(() => { /* el historial ya registra errores */ });
    }, intervalMs);
    this.timer.unref?.();
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  status() {
    return {
      rules: this.state.rules.length,
      enabled: this.state.rules.filter((r) => r.enabled).length,
      history: this.history(10),
      unreadNotifications: this.unreadCount(),
      deviceReport: this.deviceReport,
      webhookHosts: [...this.webhookHosts],
    };
  }
}

export function describeAction(a) {
  switch (a.type) {
    case 'action': return `ejecutar acción ${a.actionId}`;
    case 'webhook': return `POST a ${a.url}`;
    case 'notify': return `notificar: ${a.message || ''}`;
    case 'page': return `ir a la página ${a.page}`;
    case 'mqtt': return `publicar MQTT ${a.topic} = ${a.payload ?? ''}`;
    case 'ha': return `Home Assistant ${a.entityId} ${a.service}`;
    case 'log': return 'registrar evento';
    default: return a.type;
  }
}
export const AUTOMATION_ENV_VARS = [
  ['DECK_WEBHOOK_HOSTS', 'Hosts permitidos para webhooks salientes de reglas, separados por coma. Ej. n8n.tudominio.com,hooks.ejemplo.com:8443'],
];
