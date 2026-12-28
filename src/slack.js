// Slack (v0.20.0): token del dueño SOLO en el agente
// (DECK_SLACK_TOKEN, xoxb-/xoxp- de su workspace) y canal por defecto
// DECK_SLACK_CHANNEL (id C... o #nombre resuelto por la API).
// Sin token responde honesto «sin configurar»; nunca se inventan
// menciones. El token no viaja al panel ni se loguea.

export function loadSlackConfig(env = {}, configSlack = null) {
  const token = String(env.DECK_SLACK_TOKEN || '').trim()
    || (configSlack?.tokenEnv ? String(env[configSlack.tokenEnv] || '').trim() : '')
    || String(configSlack?.token || '').trim();
  const channel = String(env.DECK_SLACK_CHANNEL || '').trim()
    || String(configSlack?.channel || '').trim() || null;
  if (!token && !channel) return null;
  return {
    token: token || null,
    channel,
    apiBase: 'https://slack.com/api',
  };
}
export const SLACK_ENV_VARS = [
  ['DECK_SLACK_TOKEN', 'Token de Slack de tu workspace (xoxb-… de tu app de Slack). Solo en el agente.'],
  ['DECK_SLACK_CHANNEL', 'Canal por defecto de Slack: id (C0123…) o #nombre.'],
];

export class Slack {
  constructor(config, { fetchImpl = null } = {}) {
    this.config = config;
    this.fetchImpl = fetchImpl || ((...a) => fetch(...a));
    this.channelIdCache = null;
  }
  get configured() { return Boolean(this.config?.token); }
  setConfig(config) {
    this.config = config;
    this.channelIdCache = null;
    return this.status();
  }
  status() {
    if (!this.configured) {
      return { configured: false, channel: this.config?.channel || null,
        hasToken: false,
        error: 'Sin Slack configurado: cargá el token en Conexiones o DECK_SLACK_TOKEN (y el canal) en el agente. Sin token no se muestran menciones.' };
    }
    return { configured: true, channel: this.config.channel, hasToken: true };
  }
  async test() {
    const started = Date.now();
    if (!this.configured) {
      return { ok: false, ...this.status(), code: 'sin-configurar',
        latencyMs: null, checkedAt: new Date().toISOString() };
    }
    const auth = await this.api('auth.test');
    if (!auth.ok) {
      return { ok: false, configured: true, channel: this.config.channel,
        hasToken: true, code: auth.code || 'error', error: auth.error,
        latencyMs: Date.now() - started, checkedAt: new Date().toISOString() };
    }
    let channelId = null;
    let channelError = null;
    if (this.config.channel) {
      const resolved = await this.resolveChannel();
      if (resolved.ok) channelId = resolved.channelId;
      else channelError = resolved.error;
    }
    return { ok: !channelError, configured: true,
      channel: this.config.channel, channelId, hasToken: true,
      team: auth.data.team || null, user: auth.data.user || null,
      code: channelError ? 'canal' : 'ok', error: channelError,
      latencyMs: Date.now() - started, checkedAt: new Date().toISOString() };
  }
  async api(method, params = {}, { post = false } = {}) {
    if (!this.configured) return { ok: false, code: 'sin-configurar', error: this.status().error };
    try {
      const url = `${this.config.apiBase}/${method}`
        + (!post && Object.keys(params).length
          ? `?${new URLSearchParams(params)}` : '');
      const res = await this.fetchImpl(url, {
        method: post ? 'POST' : 'GET',
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: post ? JSON.stringify(params) : undefined,
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        const code = data?.error || `HTTP_${res.status}`;
        return { ok: false, code,
          error: code === 'invalid_auth' || code === 'not_authed'
            ? 'Slack rechazó el token. Revisá DECK_SLACK_TOKEN.'
            : `Slack respondió ${code}.` };
      }
      return { ok: true, data };
    } catch {
      return { ok: false, code: 'red',
        error: 'No se pudo conectar con Slack. Revisá la red del agente.' };
    }
  }
  async resolveChannel(channel = null) {
    const wanted = String(channel || this.config?.channel || '').trim();
    if (!wanted) return { ok: false, error: 'Falta el canal: cargá DECK_SLACK_CHANNEL o pasá channel.' };
    if (/^[CGD][A-Z0-9]+$/.test(wanted)) return { ok: true, channelId: wanted };
    if (this.channelIdCache?.name === wanted) return { ok: true, channelId: this.channelIdCache.id };
    const name = wanted.replace(/^#/, '').toLowerCase();
    const r = await this.api('conversations.list',
      { types: 'public_channel,private_channel', limit: '200' });
    if (!r.ok) return r;
    const found = (r.data.channels || []).find((c) => c.name === name);
    if (!found) return { ok: false, error: `Canal de Slack no encontrado: ${wanted}.` };
    this.channelIdCache = { name: wanted, id: found.id };
    return { ok: true, channelId: found.id };
  }
  async summary({ channel = null } = {}) {
    if (!this.configured) return { ok: false, ...this.status() };
    const auth = await this.api('auth.test');
    if (!auth.ok) return auth;
    const resolved = await this.resolveChannel(channel);
    if (!resolved.ok) {
      return { ok: true, configured: true, team: auth.data.team || null,
        user: auth.data.user || null, channel: null, error: resolved.error,
        messages: [], mentions: 0 };
    }
    const hist = await this.api('conversations.history',
      { channel: resolved.channelId, limit: '20' });
    if (!hist.ok) return hist;
    const me = auth.data.user_id;
    const messages = (hist.data.messages || []).map((m) => ({
      user: m.user || null,
      text: String(m.text || '').slice(0, 280),
      at: m.ts ? new Date(Number(m.ts) * 1000).toISOString() : null,
      mentionsMe: Boolean(me && String(m.text || '').includes(`<@${me}>`)),
    }));
    return { ok: true, configured: true, team: auth.data.team || null,
      user: auth.data.user || null, channelId: resolved.channelId,
      channel: channel || this.config.channel,
      mentions: messages.filter((m) => m.mentionsMe).length,
      messages };
  }
  async send(text, { channel = null } = {}) {
    const clean = String(text || '').trim().slice(0, 2000);
    if (!clean) return { ok: false, error: 'Mensaje vacío.' };
    const resolved = await this.resolveChannel(channel);
    if (!resolved.ok) return resolved;
    const r = await this.api('chat.postMessage',
      { channel: resolved.channelId, text: clean }, { post: true });
    return r.ok
      ? { ok: true, channelId: resolved.channelId, ts: r.data.ts || null }
      : r;
  }
}
