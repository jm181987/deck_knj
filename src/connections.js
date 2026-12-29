import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { writeJsonAtomic } from './robustness.js';
import { loadEnvProviders, loadLegacyProviders, normalizeProvider,
  providerView } from './ai.js';
import { localAiDirs } from './local-ai.js';
import { parseBool } from './runtime.js';

// Configuración de conexiones desde el panel (v0.22.0).
//
// Prioridad por campo: entorno (ENV) > panel (data/connections.json,
// 0600) > legacy (data/config.json) > defecto. La vista que sale al
// panel nunca trae secretos: solo hasApiKey/hasToken/hasPassword.
// Secreto vacío/omitido conserva el guardado en el panel; clear*
// lo borra del panel; un valor nuevo lo reemplaza. Si el entorno o el
// legacy traen el secreto, sigue ganando esa capa y sources lo dice.

export const CONNECTION_SECTIONS = [
  'ai', 'homeAssistant', 'mqtt', 'slack', 'knj', 'webhooks', 'update', 'system',
];

export const CONNECTION_ENV_VARS = {
  ai: ['DECK_AI_API_KEY', 'DECK_AI_BASE_URL', 'DECK_AI_MODEL', 'DECK_AI_NAME',
    'DECK_AI_MONTHLY_TOKEN_LIMIT', 'DECK_AI_MONTHLY_REQUEST_LIMIT',
    'DECK_AI_PRICE_INPUT_PER_1M', 'DECK_AI_PRICE_OUTPUT_PER_1M',
    'DECK_AI_CURRENCY', 'DECK_AI_PROVIDERS_JSON', 'DECK_AI_RATE_PER_MIN'],
  homeAssistant: ['DECK_HA_URL', 'DECK_HA_TOKEN'],
  mqtt: ['DECK_MQTT_URL', 'DECK_MQTT_USERNAME', 'DECK_MQTT_PASSWORD',
    'DECK_MQTT_TOPICS', 'DECK_MQTT_CLIENT_ID'],
  slack: ['DECK_SLACK_TOKEN', 'DECK_SLACK_CHANNEL'],
  knj: ['DECK_KNJ_STATUS_URL', 'DECK_KNJ_STATUS_TOKEN'],
  webhooks: ['DECK_WEBHOOK_HOSTS', 'DECK_AI_WEBHOOK_HOSTS'],
  update: ['DECK_UPDATE_CHECK', 'DECK_UPDATE_INTERVAL_HOURS', 'DECK_UPDATE_AUTO'],
  system: ['DECK_DEMO', 'DECK_MDNS', 'DECK_CLAUDE_DIR', 'DECK_CODEX_DIR',
    'DECK_OPENCODE_DIR', 'DECK_CURSOR_DIR'],
};

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (obj, key) => isPlainObject(obj)
  && Object.prototype.hasOwnProperty.call(obj, key);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const SECRET_QUERY_RE = /^(token|key|api[_-]?key|secret|password|passwd|auth|authorization)$/i;

function slugId(value, fallback) {
  const slug = String(value || fallback || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 40);
  return slug || fallback;
}

function parseBoolInput(value) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === 0) return Boolean(value);
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(v)) return true;
    if (['0', 'false', 'no', 'off'].includes(v)) return false;
  }
  return null;
}

function parseNumberInput(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function checkUnknown(section, body, allowed, readOnly, errors, stored) {
  if (stored) return;
  const ignored = [...readOnly, 'source', 'sources', 'status', 'configError',
    'envOverrides'];
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key) && !ignored.includes(key)) {
      errors.push(`${section}.${key}: campo desconocido`);
    }
  }
}

// URL de entrada del panel: protocolo exacto, host presente, sin
// credenciales embebidas (van en su campo secreto), sin fragmento y
// sin query salvo que la sección la permita (KNJ) y no sea secreta.
function validateUrlInput(value, field, errors, {
  protocols, allowQuery = false, allowPath = true,
} = {}) {
  if (typeof value !== 'string') {
    errors.push(`${field}: debe ser una URL en texto`);
    return undefined;
  }
  const raw = value.trim();
  let url;
  try { url = new URL(raw); } catch {
    errors.push(`${field}: URL inválida`);
    return undefined;
  }
  if (!protocols.includes(url.protocol)) {
    errors.push(`${field}: protocolo debe ser ${protocols.map((p) => p.replace(':', '')).join(' o ')}`);
    return undefined;
  }
  if (!url.hostname) {
    errors.push(`${field}: falta el host`);
    return undefined;
  }
  if (!isValidWebhookHost(url.host)) {
    errors.push(`${field}: host o puerto inválido`);
    return undefined;
  }
  if (url.username || url.password) {
    errors.push(`${field}: no pongas usuario/clave en la URL; usá el campo secreto`);
    return undefined;
  }
  if (url.hash) {
    errors.push(`${field}: no debe llevar fragmento (#...)`);
    return undefined;
  }
  if (url.search && !allowQuery) {
    errors.push(`${field}: no debe llevar query (?...)`);
    return undefined;
  }
  if (url.search && allowQuery) {
    for (const key of url.searchParams.keys()) {
      if (SECRET_QUERY_RE.test(key)) {
        errors.push(`${field}: el secreto va en el campo token, no en la query`);
        return undefined;
      }
    }
  }
  if (!allowPath && url.pathname !== '/' && url.pathname !== '') {
    errors.push(`${field}: no debe llevar ruta`);
    return undefined;
  }
  url.hash = '';
  if (url.pathname === '/') url.pathname = '';
  return url.toString().replace(/\/$/, '');
}

// URL ya existente (entorno/legacy): se sanea para la vista y para el
// cliente; si es inválida se declara, no se inventa otra.
function parseExistingUrl(raw, protocols, { allowQuery = false } = {}) {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { url: null, internalUrl: null, host: null, port: null,
      protocol: null, error: null, username: null, password: null };
  }
  let url;
  try { url = new URL(String(raw).trim()); } catch {
    return { url: null, internalUrl: null, host: null, port: null,
      protocol: null, error: 'URL inválida en la configuración vigente',
      username: null, password: null };
  }
  const internal = new URL(url.toString());
  internal.hash = '';
  if (internal.pathname === '/' && !internal.search) internal.pathname = '';
  const internalUrl = internal.toString().replace(/\/$/, '');
  const username = url.username ? decodeURIComponent(url.username) : null;
  const password = url.password ? decodeURIComponent(url.password) : null;
  url.username = ''; url.password = ''; url.hash = '';
  if (!allowQuery) url.search = '';
  else {
    for (const key of [...url.searchParams.keys()]) {
      if (SECRET_QUERY_RE.test(key)) url.searchParams.delete(key);
    }
  }
  if (url.pathname === '/') url.pathname = '';
  const clean = url.toString().replace(/\/$/, '');
  if (!protocols.includes(url.protocol) || !url.hostname
      || !isValidWebhookHost(url.host)) {
    return { url: clean, internalUrl, host: url.host || null,
      port: url.port ? Number(url.port) : null,
      protocol: url.protocol.replace(':', ''),
      error: `Protocolo no permitido: debe ser ${protocols.map((p) => p.replace(':', '')).join(' o ')}`,
      username, password };
  }
  return { url: clean, internalUrl, host: url.host,
    port: url.port ? Number(url.port) : null,
    protocol: url.protocol.replace(':', ''), error: null, username, password };
}

function mergeSecret(body, existing, target, secretKey, clearKey, field, errors, {
  trim = true,
} = {}) {
  const clear = body[clearKey];
  if (clear !== undefined && typeof clear !== 'boolean') {
    errors.push(`${field}.${clearKey}: debe ser true o false`);
  }
  const raw = body[secretKey];
  const hasNew = typeof raw === 'string' && (trim ? raw.trim() !== '' : raw !== '');
  if (raw !== undefined && raw !== null && typeof raw !== 'string') {
    errors.push(`${field}.${secretKey}: debe ser texto`);
  } else if (typeof raw === 'string' && raw.length > 4096) {
    errors.push(`${field}.${secretKey}: es demasiado largo`);
  }
  if (clear === true && hasNew) {
    errors.push(`${field}: no combines ${secretKey} nuevo con ${clearKey}`);
  }
  if (clear === true) delete target[secretKey];
  else if (hasNew) target[secretKey] = trim ? raw.trim() : raw;
  else if (existing?.[secretKey]) target[secretKey] = existing[secretKey];
  else delete target[secretKey];
}

// Campo de texto opcional: omitido conserva el panel, ''/null borra el
// panel (vuelve a legacy/defecto), texto válido reemplaza.
function mergeTextField(body, existing, target, key, field, errors, validate) {
  if (!hasOwn(body, key)) {
    if (existing?.[key] !== undefined) target[key] = clone(existing[key]);
    return;
  }
  const raw = body[key];
  if (raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    delete target[key];
    return;
  }
  const value = validate(raw, `${field}.${key}`, errors);
  if (value !== undefined) target[key] = value;
}

function textValidator({ max = 500, pattern = null, message = null } = {}) {
  return (raw, field, errors) => {
    if (typeof raw !== 'string') {
      errors.push(`${field}: debe ser texto`);
      return undefined;
    }
    const value = raw.trim();
    if (value.length > max || /[\0-\x1f\x7f]/.test(value)) {
      errors.push(`${field}: texto inválido o demasiado largo`);
      return undefined;
    }
    if (pattern && !pattern.test(value)) {
      errors.push(message || `${field}: formato inválido`);
      return undefined;
    }
    return value;
  };
}

export function isValidWebhookHost(raw) {
  if (typeof raw !== 'string') return false;
  const value = raw.trim().toLowerCase();
  if (!value || value.length > 280 || /[\s/@\\?#]/.test(value)) return false;
  let host = value;
  let port = null;
  if (value.startsWith('[')) {
    const m = value.match(/^\[([0-9a-f:]+)\](?::(\d{1,5}))?$/);
    if (!m) return false;
    host = m[1];
    port = m[2] ? Number(m[2]) : null;
    if (host.split(':').length < 3) return false;
  } else {
    const parts = value.split(':');
    if (parts.length > 2) return false;
    [host] = parts;
    if (parts.length === 2) {
      if (!/^\d{1,5}$/.test(parts[1])) return false;
      port = Number(parts[1]);
    }
    if (!host || host.length > 253) return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      if (!host.split('.').every((n) => Number(n) <= 255)) return false;
    } else if (!/^[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?)*$/.test(host)) {
      return false;
    }
  }
  return port === null || (port >= 1 && port <= 65535);
}

function normalizeHostList(raw, field, errors) {
  const list = typeof raw === 'string'
    ? raw.split(/[,\n]/)
    : (Array.isArray(raw) ? raw : null);
  if (!list) {
    errors.push(`${field}: debe ser una lista de hosts o texto separado por comas`);
    return undefined;
  }
  if (list.length > 100) {
    errors.push(`${field}: máximo 100 hosts`);
    return undefined;
  }
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string' || !isValidWebhookHost(item)) {
      errors.push(`${field}: host inválido (formato host o host:puerto, sin esquema ni ruta)`);
      continue;
    }
    const host = item.trim().toLowerCase();
    if (!out.includes(host)) out.push(host);
  }
  return out;
}

export function isValidMqttTopic(raw) {
  if (typeof raw !== 'string') return false;
  const topic = raw.trim();
  if (!topic || topic.length > 200 || /[\0-\x1f\x7f]/.test(topic)) return false;
  const levels = topic.split('/');
  for (const [i, level] of levels.entries()) {
    if (level.includes('#') && !(level === '#' && i === levels.length - 1)) return false;
    if (level.includes('+') && level !== '+') return false;
  }
  return true;
}

function normalizeTopicList(raw, field, errors) {
  const list = typeof raw === 'string'
    ? raw.split(/[,\n]/)
    : (Array.isArray(raw) ? raw : null);
  if (!list) {
    errors.push(`${field}: debe ser una lista de topics o texto separado por comas`);
    return undefined;
  }
  if (list.length > 50) {
    errors.push(`${field}: máximo 50 topics`);
    return undefined;
  }
  const out = [];
  for (const item of list) {
    if (!isValidMqttTopic(item)) {
      errors.push(`${field}: topic inválido (# solo al final como nivel, + solo como nivel)`);
      continue;
    }
    const topic = item.trim();
    if (!out.includes(topic)) out.push(topic);
  }
  return out;
}

export function isValidAbsoluteDir(raw) {
  if (typeof raw !== 'string') return false;
  const value = raw.trim();
  if (!value || value.length > 1024 || /[\0\n\r]/.test(value)) return false;
  return value.startsWith('/')
    || /^[a-zA-Z]:[\\/]/.test(value)
    || /^\\\\[^\\]+\\[^\\]+/.test(value);
}

function normalizeAi(body, existing, errors, stored) {
  checkUnknown('ai', body, ['providers', 'ratePerMin'], ['configured'], errors, stored);
  const out = {};
  if (hasOwn(body, 'providers')) {
    if (!Array.isArray(body.providers)) {
      errors.push('ai.providers: debe ser una lista');
    } else if (body.providers.length > 20) {
      errors.push('ai.providers: máximo 20 proveedores');
    } else {
      const existingById = new Map((existing.providers || []).map((p) => [p.id, p]));
      const seen = new Set();
      const providers = [];
      body.providers.forEach((raw, i) => {
        const field = `ai.providers[${i}]`;
        if (!isPlainObject(raw)) {
          errors.push(`${field}: debe ser un objeto`);
          return;
        }
        checkUnknown(field, raw,
          ['id', 'name', 'baseUrl', 'model', 'apiKey', 'clearApiKey',
            'monthlyTokenLimit', 'monthlyRequestLimit', 'priceInputPer1M',
            'priceOutputPer1M', 'currency'],
          ['host', 'configured', 'hasApiKey', 'hasModel'], errors, stored);
        let id = null;
        if (raw.id !== undefined && raw.id !== null && String(raw.id).trim() !== '') {
          if (typeof raw.id !== 'string'
              || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(raw.id.trim())) {
            errors.push(`${field}.id: usá letras, números, guión o guión bajo (máx. 40)`);
          } else id = raw.id.trim().toLowerCase();
        }
        if (!id) id = slugId(raw.name, `proveedor-${i + 1}`);
        if (seen.has(id)) errors.push(`${field}.id: proveedor duplicado`);
        seen.add(id);
        const before = existingById.get(id) || {};
        const provider = { id };
        // name
        if (raw.name === undefined) provider.name = before.name || id;
        else if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.trim().length > 60) {
          errors.push(`${field}.name: falta el nombre (máx. 60)`);
          provider.name = before.name || id;
        } else provider.name = raw.name.trim();
        // baseUrl
        if (raw.baseUrl === undefined) {
          provider.baseUrl = before.baseUrl || 'https://api.openai.com/v1';
        } else if (raw.baseUrl === null
            || (typeof raw.baseUrl === 'string' && raw.baseUrl.trim() === '')) {
          provider.baseUrl = 'https://api.openai.com/v1';
        } else {
          const url = validateUrlInput(raw.baseUrl, `${field}.baseUrl`, errors,
            { protocols: ['http:', 'https:'] });
          provider.baseUrl = url || before.baseUrl || 'https://api.openai.com/v1';
        }
        // model
        if (raw.model === undefined) provider.model = before.model || null;
        else if (raw.model === null
            || (typeof raw.model === 'string' && raw.model.trim() === '')) provider.model = null;
        else if (typeof raw.model !== 'string' || raw.model.trim().length > 120) {
          errors.push(`${field}.model: modelo inválido (máx. 120)`);
          provider.model = before.model || null;
        } else provider.model = raw.model.trim();
        for (const key of ['monthlyTokenLimit', 'monthlyRequestLimit']) {
          if (raw[key] === undefined) provider[key] = before[key] ?? null;
          else if (raw[key] === null || raw[key] === '') provider[key] = null;
          else {
            const n = parseNumberInput(raw[key]);
            if (n === null || !Number.isInteger(n) || n <= 0 || n > 1e12) {
              errors.push(`${field}.${key}: debe ser un entero mayor que 0`);
              provider[key] = before[key] ?? null;
            } else provider[key] = n;
          }
        }
        for (const key of ['priceInputPer1M', 'priceOutputPer1M']) {
          if (raw[key] === undefined) provider[key] = before[key] ?? null;
          else if (raw[key] === null || raw[key] === '') provider[key] = null;
          else {
            const n = parseNumberInput(raw[key]);
            if (n === null || n < 0 || n > 1e9) {
              errors.push(`${field}.${key}: debe ser un número mayor o igual que 0`);
              provider[key] = before[key] ?? null;
            } else provider[key] = n;
          }
        }
        if (raw.currency === undefined) provider.currency = before.currency || 'USD';
        else if (raw.currency === null
            || (typeof raw.currency === 'string' && raw.currency.trim() === '')) provider.currency = 'USD';
        else if (typeof raw.currency !== 'string'
            || !/^[A-Za-z]{3}$/.test(raw.currency.trim())) {
          errors.push(`${field}.currency: usá un código de 3 letras, ej. USD`);
          provider.currency = before.currency || 'USD';
        } else provider.currency = raw.currency.trim().toUpperCase();
        mergeSecret(raw, before, provider, 'apiKey', 'clearApiKey', field, errors);
        providers.push(provider);
      });
      out.providers = providers;
    }
  } else if (existing.providers !== undefined) {
    out.providers = clone(existing.providers);
  }
  if (hasOwn(body, 'ratePerMin')) {
    const raw = body.ratePerMin;
    if (raw === null || raw === '') delete out.ratePerMin;
    else {
      const n = parseNumberInput(raw);
      if (n === null || !Number.isInteger(n) || n < 1 || n > 10000) {
        errors.push('ai.ratePerMin: debe ser un entero entre 1 y 10000');
      } else out.ratePerMin = n;
    }
  } else if (existing.ratePerMin !== undefined) out.ratePerMin = existing.ratePerMin;
  return out;
}

function normalizeUrlSection(section, body, existing, errors, stored, {
  protocols, allowQuery = false, allowPath = true,
}) {
  checkUnknown(section, body, ['url', 'token', 'clearToken'],
    ['configured', 'host', 'hasToken'], errors, stored);
  const out = {};
  mergeTextField(body, existing, out, 'url', section, errors,
    (raw, field, errs) => validateUrlInput(raw, field, errs,
      { protocols, allowQuery, allowPath }));
  mergeSecret(body, existing, out, 'token', 'clearToken', section, errors);
  return out;
}

function normalizeMqtt(body, existing, errors, stored) {
  checkUnknown('mqtt', body,
    ['url', 'username', 'password', 'clearPassword', 'clientId', 'topics'],
    ['configured', 'connected', 'host', 'port', 'protocol', 'hasPassword',
      'subscriptions', 'lastError', 'lastConnectedAt'], errors, stored);
  const out = {};
  mergeTextField(body, existing, out, 'url', 'mqtt', errors,
    (raw, field, errs) => validateUrlInput(raw, field, errs,
      { protocols: ['mqtt:', 'mqtts:'], allowPath: false }));
  mergeTextField(body, existing, out, 'username', 'mqtt', errors,
    textValidator({ max: 256 }));
  mergeTextField(body, existing, out, 'clientId', 'mqtt', errors,
    textValidator({ max: 128, pattern: /^[A-Za-z0-9._-]+$/,
      message: 'mqtt.clientId: usá letras, números, punto, guión o guión bajo (máx. 128)' }));
  if (hasOwn(body, 'topics')) {
    if (body.topics === null || body.topics === '') delete out.topics;
    else {
      const topics = normalizeTopicList(body.topics, 'mqtt.topics', errors);
      if (topics !== undefined) out.topics = topics;
    }
  } else if (existing.topics !== undefined) out.topics = clone(existing.topics);
  mergeSecret(body, existing, out, 'password', 'clearPassword', 'mqtt', errors,
    { trim: false });
  return out;
}

function normalizeSlack(body, existing, errors, stored) {
  checkUnknown('slack', body, ['token', 'clearToken', 'channel'],
    ['configured', 'hasToken'], errors, stored);
  const out = {};
  mergeTextField(body, existing, out, 'channel', 'slack', errors,
    textValidator({ max: 80,
      pattern: /^(?:[CGD][A-Z0-9]{2,}|#?[a-zA-Z0-9][a-zA-Z0-9_-]{0,79})$/,
      message: 'slack.channel: usá un id (C...), #nombre o nombre de canal' }));
  mergeSecret(body, existing, out, 'token', 'clearToken', 'slack', errors);
  return out;
}

function normalizeWebhooks(body, existing, errors, stored) {
  checkUnknown('webhooks', body, ['hosts'], ['configured'], errors, stored);
  const out = {};
  if (hasOwn(body, 'hosts')) {
    if (body.hosts === null || body.hosts === '') delete out.hosts;
    else {
      const hosts = normalizeHostList(body.hosts, 'webhooks.hosts', errors);
      if (hosts !== undefined) out.hosts = hosts;
    }
  } else if (existing.hosts !== undefined) out.hosts = clone(existing.hosts);
  return out;
}

function normalizeUpdate(body, existing, errors, stored) {
  checkUnknown('update', body, ['enabled', 'intervalHours', 'auto'],
    ['running', 'current', 'latest', 'updateAvailable', 'checkedAt', 'error',
      'intervalMs', 'autoStatus', 'lastResult', 'androidNote'], errors, stored);
  const out = {};
  if (hasOwn(body, 'enabled')) {
    if (body.enabled === null || body.enabled === '') delete out.enabled;
    else {
      const value = parseBoolInput(body.enabled);
      if (value === null) errors.push('update.enabled: debe ser true o false');
      else out.enabled = value;
    }
  } else if (existing.enabled !== undefined) out.enabled = existing.enabled;
  if (hasOwn(body, 'intervalHours')) {
    const raw = body.intervalHours;
    if (raw === null || raw === '') delete out.intervalHours;
    else {
      const n = parseNumberInput(raw);
      if (n === null || n < 1 || n > 168) {
        errors.push('update.intervalHours: debe ser un número entre 1 y 168');
      } else out.intervalHours = n;
    }
  } else if (existing.intervalHours !== undefined) {
    out.intervalHours = existing.intervalHours;
  }
  if (hasOwn(body, 'auto')) {
    if (body.auto === null || body.auto === '') delete out.auto;
    else {
      const value = parseBoolInput(body.auto);
      if (value === null) errors.push('update.auto: debe ser true o false');
      else out.auto = value;
    }
  } else if (existing.auto !== undefined) out.auto = existing.auto;
  return out;
}

const DIR_KEYS = ['claude', 'codex', 'opencode', 'cursor'];
function normalizeSystem(body, existing, errors, stored) {
  checkUnknown('system', body, ['demo', 'mdns', 'dirs'],
    ['mdnsActive', 'mdnsAvailable', 'local'], errors, stored);
  const out = {};
  for (const key of ['demo', 'mdns']) {
    if (hasOwn(body, key)) {
      if (body[key] === null || body[key] === '') delete out[key];
      else {
        const value = parseBoolInput(body[key]);
        if (value === null) errors.push(`system.${key}: debe ser true o false`);
        else out[key] = value;
      }
    } else if (existing[key] !== undefined) out[key] = existing[key];
  }
  const dirs = { ...(existing.dirs || {}) };
  if (hasOwn(body, 'dirs')) {
    if (body.dirs === null) {
      for (const key of DIR_KEYS) delete dirs[key];
    } else if (!isPlainObject(body.dirs)) {
      errors.push('system.dirs: debe ser un objeto {claude, codex, opencode, cursor}');
    } else {
      checkUnknown('system.dirs', body.dirs, DIR_KEYS, [], errors, stored);
      for (const key of DIR_KEYS) {
        if (!hasOwn(body.dirs, key)) continue;
        const raw = body.dirs[key];
        if (raw === null || (typeof raw === 'string' && raw.trim() === '')) {
          delete dirs[key];
        } else if (!isValidAbsoluteDir(raw)) {
          errors.push(`system.dirs.${key}: debe ser una ruta absoluta (ej. /home/... o C:\\...)`);
        } else dirs[key] = raw.trim();
      }
    }
  }
  if (Object.keys(dirs).length) out.dirs = dirs;
  return out;
}

// Normaliza una sección enviada por el panel fusionándola con la ya
// guardada en el panel. Devuelve la sección de panel resultante (con
// secretos solo si quedaron guardados) o errors[] sin valores.
export function normalizeConnectionSection(section, body, existing = {}, {
  stored = false,
} = {}) {
  const errors = [];
  if (!CONNECTION_SECTIONS.includes(section)) {
    return { ok: false, errors: [`Sección desconocida: ${section}`], value: null };
  }
  if (!isPlainObject(body)) {
    return { ok: false, errors: [`${section}: el cuerpo debe ser un objeto`], value: null };
  }
  const before = isPlainObject(existing) ? existing : {};
  let value;
  switch (section) {
    case 'ai': value = normalizeAi(body, before, errors, stored); break;
    case 'homeAssistant':
      value = normalizeUrlSection(section, body, before, errors, stored,
        { protocols: ['http:', 'https:'] });
      break;
    case 'mqtt': value = normalizeMqtt(body, before, errors, stored); break;
    case 'slack': value = normalizeSlack(body, before, errors, stored); break;
    case 'knj':
      value = normalizeUrlSection(section, body, before, errors, stored,
        { protocols: ['http:', 'https:'], allowQuery: true });
      break;
    case 'webhooks': value = normalizeWebhooks(body, before, errors, stored); break;
    case 'update': value = normalizeUpdate(body, before, errors, stored); break;
    case 'system': value = normalizeSystem(body, before, errors, stored); break;
    default: value = {};
  }
  return { ok: errors.length === 0, errors, value: errors.length ? null : value };
}

export class ConnectionsStore {
  constructor(dataDir, { log = null } = {}) {
    this.path = join(dataDir, 'connections.json');
    this.log = log;
    this.sections = {};
    this.load();
  }
  load() {
    this.sections = {};
    if (!existsSync(this.path)) return this.sections;
    try { chmodSync(this.path, 0o600); } catch { /* Windows: ACL del usuario */ }
    let raw;
    try {
      raw = JSON.parse(readFileSync(this.path, 'utf8'));
    } catch {
      this.log?.warn('connections.json ilegible; se ignora hasta el próximo guardado');
      return this.sections;
    }
    const source = isPlainObject(raw?.sections) ? raw.sections : raw;
    if (!isPlainObject(source)) return this.sections;
    for (const section of CONNECTION_SECTIONS) {
      if (!isPlainObject(source[section])) continue;
      const normalized = normalizeConnectionSection(section, source[section], {},
        { stored: true });
      if (normalized.ok) this.sections[section] = normalized.value;
      else {
        this.log?.warn('Sección de connections.json inválida; se ignora',
          { section, errors: normalized.errors.join(' ') });
      }
    }
    return this.sections;
  }
  reload() { return this.load(); }
  get(section) { return clone(this.sections[section] || {}); }
  has(section) { return hasOwn(this.sections, section); }
  save() {
    mkdirSync(dirname(this.path), { recursive: true });
    writeJsonAtomic(this.path, { version: 1, sections: this.sections },
      { mode: 0o600 });
    try { chmodSync(this.path, 0o600); } catch { /* Windows: ACL del usuario */ }
  }
  set(section, value) {
    this.sections = { ...this.sections, [section]: clone(value) };
    this.save();
    return this.get(section);
  }
  delete(section) {
    if (!this.has(section)) return false;
    const next = { ...this.sections };
    delete next[section];
    this.sections = next;
    this.save();
    return true;
  }
}

const envPresent = (env, name) => env?.[name] !== undefined && env?.[name] !== null
  && String(env[name]).trim() !== '';
const envText = (env, name) => String(env[name]).trim();

function pick(layers) {
  for (const layer of layers) {
    if (layer.present) return { value: layer.value, source: layer.source };
  }
  return { value: null, source: 'defecto' };
}

function legacySecret(env, raw, envKey) {
  if (envKey && envPresent(env, envKey)) return String(env[envKey]);
  if (typeof raw === 'string' && raw !== '') return raw;
  return null;
}

function parseListLoose(raw) {
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean);
  if (typeof raw === 'string') {
    return raw.split(/[,\n]/).map((v) => v.trim()).filter(Boolean);
  }
  return [];
}

export function resolveConnections({
  env = {},
  legacy = {},
  panel = {},
  publicMode = false,
  demoMode = null,
  defaultDirs = null,
  defaultMqttClientId = null,
} = {}) {
  const sources = {};
  const envOverridesBySection = {};
  const configErrors = {};
  const connections = {};
  const effective = {};
  const markEnv = (section, names) => {
    envOverridesBySection[section] ||= [];
    for (const name of names) {
      if (!envOverridesBySection[section].includes(name)) {
        envOverridesBySection[section].push(name);
      }
    }
  };
  for (const section of CONNECTION_SECTIONS) {
    sources[section] = {};
    envOverridesBySection[section] = [];
    configErrors[section] = null;
  }

  // --- IA ---
  {
    const panelAi = panel.ai || {};
    const legacyAi = isPlainObject(legacy.ai) ? legacy.ai : {};
    const providerEnvNames = CONNECTION_ENV_VARS.ai
      .filter((name) => name !== 'DECK_AI_RATE_PER_MIN' && envPresent(env, name));
    const envTrigger = ['DECK_AI_API_KEY', 'DECK_AI_BASE_URL', 'DECK_AI_MODEL',
      'DECK_AI_PROVIDERS_JSON'].some((name) => envPresent(env, name));
    let providers;
    if (envTrigger) {
      providers = loadEnvProviders(env);
      sources.ai.providers = 'entorno';
      markEnv('ai', providerEnvNames);
    } else if (hasOwn(panelAi, 'providers')) {
      providers = (panelAi.providers || [])
        .map((p, i) => normalizeProvider(p, {}, `proveedor-${i + 1}`))
        .filter(Boolean);
      sources.ai.providers = 'panel';
    } else if (Array.isArray(legacyAi.providers)) {
      providers = loadLegacyProviders(env, legacyAi);
      sources.ai.providers = 'config';
    } else {
      providers = [];
      sources.ai.providers = 'defecto';
    }
    if (envTrigger && providers.length === 0) {
      configErrors.ai = 'La configuración de IA del entorno no trae un proveedor válido';
    }
    if (envPresent(env, 'DECK_AI_PROVIDERS_JSON')) {
      try {
        if (!Array.isArray(JSON.parse(env.DECK_AI_PROVIDERS_JSON))) {
          configErrors.ai = 'DECK_AI_PROVIDERS_JSON debe ser una lista JSON';
        }
      } catch {
        configErrors.ai = 'DECK_AI_PROVIDERS_JSON no es JSON válido';
      }
    }
    // Modificadores sueltos del principal (nombre/límites/precios) pisan
    // esos campos del proveedor principal de panel/legacy sin crear uno.
    if (!envTrigger) {
      const modifierNames = ['DECK_AI_NAME', 'DECK_AI_MONTHLY_TOKEN_LIMIT',
        'DECK_AI_MONTHLY_REQUEST_LIMIT', 'DECK_AI_PRICE_INPUT_PER_1M',
        'DECK_AI_PRICE_OUTPUT_PER_1M', 'DECK_AI_CURRENCY']
        .filter((name) => envPresent(env, name));
      const principal = providers.find((provider) => provider.id === 'principal');
      if (modifierNames.length && principal) {
        const applied = [];
        providers = providers.map((provider) => {
          if (provider.id !== 'principal') return provider;
          const next = { ...provider };
          if (envPresent(env, 'DECK_AI_NAME')) {
            next.name = envText(env, 'DECK_AI_NAME').slice(0, 60);
            applied.push('DECK_AI_NAME');
          }
          const numeric = [
            ['DECK_AI_MONTHLY_TOKEN_LIMIT', 'monthlyTokenLimit', false],
            ['DECK_AI_MONTHLY_REQUEST_LIMIT', 'monthlyRequestLimit', false],
            ['DECK_AI_PRICE_INPUT_PER_1M', 'priceInputPer1M', true],
            ['DECK_AI_PRICE_OUTPUT_PER_1M', 'priceOutputPer1M', true],
          ];
          for (const [envName, key, allowZero] of numeric) {
            if (!envPresent(env, envName)) continue;
            const n = Number(env[envName]);
            if (Number.isFinite(n) && (allowZero ? n >= 0 : n > 0)) {
              next[key] = n;
              applied.push(envName);
            }
          }
          if (envPresent(env, 'DECK_AI_CURRENCY')) {
            next.currency = envText(env, 'DECK_AI_CURRENCY').slice(0, 8);
            applied.push('DECK_AI_CURRENCY');
          }
          return next;
        });
        if (applied.length) {
          sources.ai.providerOverrides = 'entorno';
          markEnv('ai', applied);
        }
      }
    }
    const envRate = envPresent(env, 'DECK_AI_RATE_PER_MIN')
      ? Number(env.DECK_AI_RATE_PER_MIN) : null;
    const rate = pick([
      { present: envRate !== null && Number.isFinite(envRate) && envRate > 0,
        value: envRate, source: 'entorno' },
      { present: panelAi.ratePerMin !== undefined, value: panelAi.ratePerMin,
        source: 'panel' },
      { present: Number(legacyAi.ratePerMin) > 0,
        value: Number(legacyAi.ratePerMin), source: 'config' },
      { present: true, value: 20, source: 'defecto' },
    ]);
    sources.ai.ratePerMin = rate.source;
    if (rate.source === 'entorno') markEnv('ai', ['DECK_AI_RATE_PER_MIN']);
    effective.ai = { providers, ratePerMin: rate.value };
    connections.ai = {
      providers: providers.map(providerView),
      ratePerMin: rate.value,
      configured: providers.some((p) => Boolean(p.apiKey)),
    };
  }

  // --- Home Assistant / KNJ (URL + token) ---
  const resolveUrlToken = (section, {
    envUrl, envToken, legacySection, legacyUrlKeys, legacyTokenKeys,
    legacyTokenEnvKey, protocols, allowQuery = false,
  }) => {
    const panelSection = panel[section] || {};
    const urlPick = pick([
      { present: envPresent(env, envUrl), value: envText(env, envUrl), source: 'entorno' },
      { present: panelSection.url !== undefined, value: panelSection.url, source: 'panel' },
      { present: legacyUrlKeys.some((k) => legacySection?.[k]),
        value: legacyUrlKeys.map((k) => legacySection?.[k]).find(Boolean),
        source: 'config' },
      { present: true, value: null, source: 'defecto' },
    ]);
    const legacyToken = legacySecret(env,
      legacyTokenKeys.map((k) => legacySection?.[k]).find((v) => typeof v === 'string' && v !== ''),
      legacySection?.[legacyTokenEnvKey]);
    const tokenPick = pick([
      { present: envPresent(env, envToken), value: envText(env, envToken), source: 'entorno' },
      { present: Boolean(panelSection.token), value: panelSection.token, source: 'panel' },
      { present: Boolean(legacyToken), value: legacyToken, source: 'config' },
      { present: true, value: null, source: 'defecto' },
    ]);
    sources[section].url = urlPick.source;
    sources[section].token = tokenPick.source;
    if (urlPick.source === 'entorno') markEnv(section, [envUrl]);
    if (tokenPick.source === 'entorno') markEnv(section, [envToken]);
    const parsed = parseExistingUrl(urlPick.value, protocols, { allowQuery });
    configErrors[section] = parsed.error;
    const config = parsed.url && !parsed.error
      ? { url: parsed.internalUrl || parsed.url, host: parsed.host,
          token: tokenPick.value || null }
      : null;
    effective[section] = config;
    connections[section] = {
      url: parsed.url,
      host: parsed.host,
      hasToken: Boolean(tokenPick.value),
      configured: section === 'homeAssistant'
        ? Boolean(config?.url && config?.token)
        : Boolean(config?.url),
    };
  };
  resolveUrlToken('homeAssistant', {
    envUrl: 'DECK_HA_URL', envToken: 'DECK_HA_TOKEN',
    legacySection: isPlainObject(legacy.homeAssistant) ? legacy.homeAssistant : {},
    legacyUrlKeys: ['url'], legacyTokenKeys: ['token'],
    legacyTokenEnvKey: 'tokenEnv', protocols: ['http:', 'https:'],
  });
  resolveUrlToken('knj', {
    envUrl: 'DECK_KNJ_STATUS_URL', envToken: 'DECK_KNJ_STATUS_TOKEN',
    legacySection: isPlainObject(legacy.knj) ? legacy.knj : {},
    legacyUrlKeys: ['statusUrl', 'url'], legacyTokenKeys: ['statusToken', 'token'],
    legacyTokenEnvKey: 'statusTokenEnv', protocols: ['http:', 'https:'],
    allowQuery: true,
  });

  // --- MQTT ---
  {
    const panelMqtt = panel.mqtt || {};
    const legacyMqtt = isPlainObject(legacy.mqtt) ? legacy.mqtt : {};
    const legacyPassword = legacySecret(env, legacyMqtt.password,
      legacyMqtt.passwordEnv);
    const fields = {
      url: pick([
        { present: envPresent(env, 'DECK_MQTT_URL'), value: envText(env, 'DECK_MQTT_URL'), source: 'entorno' },
        { present: panelMqtt.url !== undefined, value: panelMqtt.url, source: 'panel' },
        { present: Boolean(legacyMqtt.url), value: legacyMqtt.url, source: 'config' },
        { present: true, value: null, source: 'defecto' },
      ]),
      username: pick([
        { present: envPresent(env, 'DECK_MQTT_USERNAME'), value: envText(env, 'DECK_MQTT_USERNAME'), source: 'entorno' },
        { present: panelMqtt.username !== undefined, value: panelMqtt.username, source: 'panel' },
        { present: Boolean(legacyMqtt.username), value: legacyMqtt.username, source: 'config' },
        { present: true, value: null, source: 'defecto' },
      ]),
      password: pick([
        { present: envPresent(env, 'DECK_MQTT_PASSWORD'), value: String(env.DECK_MQTT_PASSWORD), source: 'entorno' },
        { present: Boolean(panelMqtt.password), value: panelMqtt.password, source: 'panel' },
        { present: Boolean(legacyPassword), value: legacyPassword, source: 'config' },
        { present: true, value: null, source: 'defecto' },
      ]),
      clientId: pick([
        { present: envPresent(env, 'DECK_MQTT_CLIENT_ID'), value: envText(env, 'DECK_MQTT_CLIENT_ID'), source: 'entorno' },
        { present: panelMqtt.clientId !== undefined, value: panelMqtt.clientId, source: 'panel' },
        { present: Boolean(legacyMqtt.clientId), value: legacyMqtt.clientId, source: 'config' },
        { present: true, value: defaultMqttClientId
            || `deck-knj-${randomBytes(4).toString('hex')}`, source: 'defecto' },
      ]),
      topics: pick([
        { present: envPresent(env, 'DECK_MQTT_TOPICS'),
          value: parseListLoose(env.DECK_MQTT_TOPICS), source: 'entorno' },
        { present: panelMqtt.topics !== undefined, value: panelMqtt.topics || [], source: 'panel' },
        { present: legacyMqtt.topics !== undefined,
          value: parseListLoose(legacyMqtt.topics), source: 'config' },
        { present: true, value: [], source: 'defecto' },
      ]),
    };
    const envNameByField = { url: 'DECK_MQTT_URL', username: 'DECK_MQTT_USERNAME',
      password: 'DECK_MQTT_PASSWORD', clientId: 'DECK_MQTT_CLIENT_ID',
      topics: 'DECK_MQTT_TOPICS' };
    for (const [field, result] of Object.entries(fields)) {
      sources.mqtt[field] = result.source;
      if (result.source === 'entorno') markEnv('mqtt', [envNameByField[field]]);
    }
    const parsed = parseExistingUrl(fields.url.value, ['mqtt:', 'mqtts:']);
    configErrors.mqtt = parsed.error;
    let username = fields.username.value || null;
    let password = fields.password.value || null;
    if (!username && parsed.username) {
      username = parsed.username;
      sources.mqtt.username = sources.mqtt.url;
    }
    if (!password && parsed.password) {
      password = parsed.password;
      sources.mqtt.password = sources.mqtt.url;
    }
    const topics = [...new Set((fields.topics.value || [])
      .map((t) => String(t).trim()).filter(Boolean))].slice(0, 50);
    if (topics.some((t) => !isValidMqttTopic(t)) && !configErrors.mqtt) {
      configErrors.mqtt = 'Hay un topic MQTT inválido en la configuración vigente';
    }
    const config = parsed.url && !parsed.error ? {
      url: parsed.url,
      protocol: parsed.protocol,
      host: new URL(parsed.url).hostname,
      port: parsed.port || (parsed.protocol === 'mqtts' ? 8883 : 1883),
      username,
      password,
      clientId: fields.clientId.value,
      topics: topics.filter((topic) => isValidMqttTopic(topic)),
    } : null;
    effective.mqtt = config;
    connections.mqtt = {
      url: parsed.url,
      username,
      hasPassword: Boolean(password),
      clientId: fields.clientId.value,
      topics,
      configured: Boolean(config),
      connected: false,
      host: config?.host || parsed.host,
      port: config?.port || parsed.port,
      protocol: config?.protocol || parsed.protocol,
    };
  }

  // --- Slack ---
  {
    const panelSlack = panel.slack || {};
    const legacySlack = isPlainObject(legacy.slack) ? legacy.slack : {};
    const legacyToken = legacySecret(env, legacySlack.token, legacySlack.tokenEnv);
    const token = pick([
      { present: envPresent(env, 'DECK_SLACK_TOKEN'), value: envText(env, 'DECK_SLACK_TOKEN'), source: 'entorno' },
      { present: Boolean(panelSlack.token), value: panelSlack.token, source: 'panel' },
      { present: Boolean(legacyToken), value: legacyToken, source: 'config' },
      { present: true, value: null, source: 'defecto' },
    ]);
    const channel = pick([
      { present: envPresent(env, 'DECK_SLACK_CHANNEL'), value: envText(env, 'DECK_SLACK_CHANNEL'), source: 'entorno' },
      { present: panelSlack.channel !== undefined, value: panelSlack.channel, source: 'panel' },
      { present: Boolean(legacySlack.channel), value: legacySlack.channel, source: 'config' },
      { present: true, value: null, source: 'defecto' },
    ]);
    sources.slack.token = token.source;
    sources.slack.channel = channel.source;
    if (token.source === 'entorno') markEnv('slack', ['DECK_SLACK_TOKEN']);
    if (channel.source === 'entorno') markEnv('slack', ['DECK_SLACK_CHANNEL']);
    effective.slack = token.value || channel.value
      ? { token: token.value || null, channel: channel.value || null,
          apiBase: 'https://slack.com/api' }
      : null;
    connections.slack = {
      channel: channel.value || null,
      hasToken: Boolean(token.value),
      configured: Boolean(token.value),
    };
  }

  // --- Webhooks salientes ---
  {
    const envHosts = [
      ...parseListLoose(env.DECK_WEBHOOK_HOSTS || ''),
      ...parseListLoose(env.DECK_AI_WEBHOOK_HOSTS || ''),
    ];
    const legacyHosts = parseListLoose(
      legacy.webhookHosts ?? legacy.webhooks?.hosts ?? []);
    const hostsPick = pick([
      { present: envPresent(env, 'DECK_WEBHOOK_HOSTS')
          || envPresent(env, 'DECK_AI_WEBHOOK_HOSTS'),
        value: envHosts, source: 'entorno' },
      { present: panel.webhooks?.hosts !== undefined,
        value: panel.webhooks?.hosts || [], source: 'panel' },
      { present: legacy.webhookHosts !== undefined
          || legacy.webhooks?.hosts !== undefined,
        value: legacyHosts, source: 'config' },
      { present: true, value: [], source: 'defecto' },
    ]);
    sources.webhooks.hosts = hostsPick.source;
    if (hostsPick.source === 'entorno') {
      markEnv('webhooks', ['DECK_WEBHOOK_HOSTS', 'DECK_AI_WEBHOOK_HOSTS']
        .filter((name) => envPresent(env, name)));
    }
    const hosts = [];
    for (const raw of hostsPick.value || []) {
      const host = String(raw).trim().toLowerCase();
      if (!isValidWebhookHost(host)) {
        configErrors.webhooks = 'Hay un host de webhook inválido en la configuración vigente';
        continue;
      }
      if (!hosts.includes(host)) hosts.push(host);
    }
    effective.webhooks = { hosts };
    connections.webhooks = { hosts, configured: hosts.length > 0 };
  }

  // --- Actualización ---
  {
    const panelUpdate = panel.update || {};
    const legacyUpdate = isPlainObject(legacy.update) ? legacy.update : {};
    const envEnabled = envPresent(env, 'DECK_UPDATE_CHECK')
      ? !['0', 'false', 'no', 'off'].includes(envText(env, 'DECK_UPDATE_CHECK').toLowerCase())
      : null;
    const enabled = pick([
      { present: envEnabled !== null, value: envEnabled, source: 'entorno' },
      { present: panelUpdate.enabled !== undefined, value: panelUpdate.enabled, source: 'panel' },
      { present: typeof legacyUpdate.enabled === 'boolean',
        value: legacyUpdate.enabled, source: 'config' },
      { present: true, value: true, source: 'defecto' },
    ]);
    const envHours = envPresent(env, 'DECK_UPDATE_INTERVAL_HOURS')
      ? Number(env.DECK_UPDATE_INTERVAL_HOURS) : null;
    const clampHours = (n) => Math.max(1, Math.min(168, n));
    const interval = pick([
      { present: envHours !== null && Number.isFinite(envHours) && envHours > 0,
        value: clampHours(envHours), source: 'entorno' },
      { present: panelUpdate.intervalHours !== undefined,
        value: panelUpdate.intervalHours, source: 'panel' },
      { present: Number(legacyUpdate.intervalHours) > 0,
        value: clampHours(Number(legacyUpdate.intervalHours)), source: 'config' },
      { present: true, value: 6, source: 'defecto' },
    ]);
    const envAuto = envPresent(env, 'DECK_UPDATE_AUTO')
      ? !['0', 'false', 'no', 'off'].includes(envText(env, 'DECK_UPDATE_AUTO').toLowerCase())
      : null;
    const auto = pick([
      { present: envAuto !== null, value: envAuto, source: 'entorno' },
      { present: panelUpdate.auto !== undefined, value: panelUpdate.auto, source: 'panel' },
      { present: typeof legacyUpdate.auto === 'boolean',
        value: legacyUpdate.auto, source: 'config' },
      { present: true, value: true, source: 'defecto' },
    ]);
    sources.update.enabled = enabled.source;
    sources.update.intervalHours = interval.source;
    sources.update.auto = auto.source;
    if (enabled.source === 'entorno') markEnv('update', ['DECK_UPDATE_CHECK']);
    if (interval.source === 'entorno') markEnv('update', ['DECK_UPDATE_INTERVAL_HOURS']);
    if (auto.source === 'entorno') markEnv('update', ['DECK_UPDATE_AUTO']);
    effective.update = {
      enabled: Boolean(enabled.value),
      auto: Boolean(auto.value),
      intervalHours: interval.value,
      intervalMs: Math.round(interval.value * 3600_000),
    };
    connections.update = {
      enabled: effective.update.enabled,
      auto: effective.update.auto,
      intervalHours: interval.value,
    };
  }

  // --- Sistema: demo, mDNS y carpetas de sesiones IA locales ---
  {
    const panelSystem = panel.system || {};
    const legacySystem = isPlainObject(legacy.system) ? legacy.system : {};
    const legacyDemo = legacySystem.demo ?? legacy.demo;
    const legacyMdns = legacySystem.mdns ?? legacy.mdns;
    const legacyDirs = legacySystem.dirs || legacy.localAiDirs
      || legacy.localAi?.dirs || {};
    const demo = pick([
      { present: demoMode !== null && demoMode !== undefined,
        value: Boolean(demoMode), source: 'entorno' },
      { present: envPresent(env, 'DECK_DEMO'),
        value: env.DECK_DEMO === '1', source: 'entorno' },
      { present: panelSystem.demo !== undefined, value: panelSystem.demo, source: 'panel' },
      { present: typeof legacyDemo === 'boolean', value: legacyDemo, source: 'config' },
      { present: true, value: false, source: 'defecto' },
    ]);
    const mdns = pick([
      { present: env.DECK_MDNS !== undefined && env.DECK_MDNS !== null,
        value: parseBool(env.DECK_MDNS, 'DECK_MDNS'), source: 'entorno' },
      { present: panelSystem.mdns !== undefined, value: panelSystem.mdns, source: 'panel' },
      { present: typeof legacyMdns === 'boolean', value: legacyMdns, source: 'config' },
      { present: true, value: !publicMode, source: 'defecto' },
    ]);
    sources.system.demo = demo.source;
    sources.system.mdns = mdns.source;
    if (demo.source === 'entorno' && envPresent(env, 'DECK_DEMO')) {
      markEnv('system', ['DECK_DEMO']);
    }
    if (mdns.source === 'entorno') markEnv('system', ['DECK_MDNS']);
    const defaults = defaultDirs || Object.fromEntries(
      localAiDirs({ ...env, DECK_CLAUDE_DIR: undefined, DECK_CODEX_DIR: undefined,
        DECK_OPENCODE_DIR: undefined, DECK_CURSOR_DIR: undefined })
        .map((tool) => [tool.id === 'claude-code' ? 'claude' : tool.id, tool.dir]));
    const dirs = {};
    sources.system.dirs = {};
    const dirEnv = { claude: 'DECK_CLAUDE_DIR', codex: 'DECK_CODEX_DIR',
      opencode: 'DECK_OPENCODE_DIR', cursor: 'DECK_CURSOR_DIR' };
    for (const key of DIR_KEYS) {
      const result = pick([
        { present: envPresent(env, dirEnv[key]), value: envText(env, dirEnv[key]), source: 'entorno' },
        { present: panelSystem.dirs?.[key] !== undefined,
          value: panelSystem.dirs?.[key], source: 'panel' },
        { present: Boolean(legacyDirs?.[key]), value: legacyDirs[key], source: 'config' },
        { present: true, value: defaults[key] || null, source: 'defecto' },
      ]);
      dirs[key] = result.value;
      sources.system.dirs[key] = result.source;
      if (result.source === 'entorno') markEnv('system', [dirEnv[key]]);
    }
    effective.system = {
      demo: Boolean(demo.value),
      mdns: Boolean(mdns.value),
      dirs,
    };
    connections.system = {
      demo: effective.system.demo,
      mdns: effective.system.mdns,
      dirs: { ...dirs },
    };
  }

  const envOverrides = [...new Set(
    CONNECTION_SECTIONS.flatMap((section) => envOverridesBySection[section]))];
  return {
    connections, sources, envOverrides, envOverridesBySection,
    effective, configErrors,
  };
}
