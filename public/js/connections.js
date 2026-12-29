// Configuración desde el panel (v0.22.0): tarjetas admin para IA,
// Home Assistant, MQTT, Slack, estado KNJ, webhooks, actualización y
// sistema. Contrato: GET/PUT/POST test/DELETE /api/connections[/:section].
// Los secretos nunca llegan al navegador (solo hasApiKey/hasToken/
// hasPassword): campo vacío = conservar, checkbox = borrar el guardado.
import { t } from './i18n.js?v=0.28.0';

const esc = (s) => String(s ?? '').replace(/[&<>\"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const splitList = (v) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[\n,]/))
  .map((x) => String(x).trim()).filter(Boolean))];
const numOrNull = (v) => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const CONNECTION_SECTIONS = ['ai', 'homeAssistant', 'mqtt', 'slack',
  'knj', 'webhooks', 'update', 'system'];

const TITLES = {
  ai: 'IA: proveedores y claves',
  homeAssistant: 'Home Assistant',
  mqtt: 'MQTT',
  slack: 'Slack',
  knj: 'Estado KNJ',
  webhooks: 'Webhooks salientes',
  update: 'Actualización automática',
  system: 'Sistema',
};

export function createConnectionsUI({ getAdminToken, showSection, onSectionSaved } = {}) {
  let state = { connections: {}, sources: {}, envOverrides: {}, publicMode: false };
  let loaded = false;
  let loadError = null;
  const drafts = {}; // borradores por sección (incluye secreto tipeado, sin guardar)
  const messages = {}; // section -> { kind: 'ok'|'error'|'info', text }
  const dirty = new Set();
  const busy = new Set();

  const rawSection = (section) => state.connections?.[section] || {};

  function normalize(section, raw = {}) {
    switch (section) {
      case 'ai': return {
        ratePerMin: raw.ratePerMin ?? 20,
        providers: (Array.isArray(raw.providers) ? raw.providers : []).map((p) => ({
          id: p.id || '', name: p.name || '', baseUrl: p.baseUrl || '',
          model: p.model || '', apiKey: '', clearApiKey: false,
          hasApiKey: Boolean(p.hasApiKey),
          monthlyTokenLimit: p.monthlyTokenLimit ?? null,
          monthlyRequestLimit: p.monthlyRequestLimit ?? null,
          priceInputPer1M: p.priceInputPer1M ?? null,
          priceOutputPer1M: p.priceOutputPer1M ?? null,
          currency: p.currency || '', _existing: true,
        })),
      };
      case 'homeAssistant': return { url: raw.url || '', token: '',
        clearToken: false, hasToken: Boolean(raw.hasToken) };
      case 'mqtt': return { url: raw.url || '', username: raw.username || '',
        password: '', clearPassword: false, hasPassword: Boolean(raw.hasPassword),
        clientId: raw.clientId || '', topics: splitList(raw.topics) };
      case 'slack': return { token: '', clearToken: false,
        hasToken: Boolean(raw.hasToken), channel: raw.channel || '' };
      case 'knj': return { url: raw.url || '', token: '', clearToken: false,
        hasToken: Boolean(raw.hasToken) };
      case 'webhooks': return { hosts: splitList(raw.hosts) };
      case 'update': return { enabled: raw.enabled !== false,
        auto: raw.auto !== false,
        intervalHours: raw.intervalHours ?? 6,
        lastResult: raw.lastResult || null,
        autoStatus: raw.autoStatus || null };
      case 'system': return { demo: Boolean(raw.demo),
        mdns: raw.mdns == null ? !state.publicMode : Boolean(raw.mdns),
        dirs: { claude: raw.dirs?.claude || '', codex: raw.dirs?.codex || '',
          opencode: raw.dirs?.opencode || '', cursor: raw.dirs?.cursor || '' } };
      default: return {};
    }
  }

  const dataFor = (section) => drafts[section]
    || normalize(section, rawSection(section));

  // ---- Fuente / entorno: se aceptan las formas razonables del contrato
  // (string por sección, objeto por campo, boolean/array/objeto en
  // envOverrides) y se muestra exacto lo que el agente declara.
  function sourceKind(value) {
    const v = String(value ?? '').trim().toLowerCase();
    if (['panel', 'config', 'stored', 'local', 'manual', 'guardado'].includes(v)) return 'panel';
    if (['env', 'environment', 'entorno', 'variable'].includes(v)) return 'env';
    if (['default', 'defecto', 'system', 'sistema'].includes(v)) return 'default';
    if (['mixed', 'mixta', 'mixto'].includes(v)) return 'mixed';
    return v || 'default';
  }
  function sourceEntries(section) {
    const raw = state.sources?.[section];
    if (raw == null || raw === '') return [['', 'default']];
    if (typeof raw === 'string') return [['', sourceKind(raw)]];
    if (typeof raw === 'object') {
      const own = raw.source || raw.origin || raw.value;
      const fields = raw.fields && typeof raw.fields === 'object' ? raw.fields : null;
      if (own && !fields) return [['', sourceKind(own)]];
      const entries = Object.entries(fields || raw)
        .filter(([k]) => !['source', 'origin', 'value', 'fields'].includes(k))
        .map(([k, v]) => [k, sourceKind(typeof v === 'object' ? (v?.source || v?.origin) : v)]);
      if (entries.length) return entries;
      if (own) return [['', sourceKind(own)]];
    }
    return [['', 'default']];
  }
  function envEntries(section) {
    const raw = state.envOverrides?.[section];
    if (!raw) return [];
    if (raw === true) return [''];
    if (typeof raw === 'string') return [raw];
    if (Array.isArray(raw)) {
      return raw.map((x) => (typeof x === 'object' ? (x?.name || x?.field || '') : String(x)));
    }
    if (typeof raw === 'object') {
      return Object.entries(raw).filter(([, v]) => Boolean(v)).map(([k]) => k);
    }
    return [''];
  }
  const sourceLabel = (kind) => ({
    panel: t('desde el panel'), env: t('viene del entorno'),
    default: t('por defecto'), mixed: t('fuente mixta'),
  }[kind] || kind);
  function sourceText(section) {
    const entries = sourceEntries(section);
    const kinds = [...new Set(entries.map(([, k]) => k))];
    if (kinds.length === 1) return sourceLabel(kinds[0]);
    return `${t('fuente mixta')}: ${entries
      .map(([field, kind]) => `${field ? `${field} ` : ''}${sourceLabel(kind)}`).join(' · ')}`;
  }

  function statusFor(section, data) {
    const raw = rawSection(section);
    let text; let tone = 'muted';
    if (section === 'ai') {
      text = data.providers.length
        ? t('{n} proveedor(es)', { n: data.providers.length }) : t('Sin configurar');
      tone = data.providers.length ? 'ok' : 'muted';
    } else if (section === 'homeAssistant') {
      const has = Boolean(data.url) + Boolean(data.hasToken || data.token);
      text = has === 2 ? t('Configurada') : has === 1 ? t('Incompleta') : t('Sin configurar');
      tone = has === 2 ? 'ok' : has === 1 ? 'warn' : 'muted';
    } else if (section === 'mqtt') {
      text = data.url ? t('Configurada') : t('Sin configurar');
      tone = data.url ? 'ok' : 'muted';
    } else if (section === 'slack') {
      text = (data.hasToken || data.token) ? t('Configurada') : t('Sin configurar');
      tone = (data.hasToken || data.token) ? 'ok' : 'muted';
    } else if (section === 'knj') {
      text = data.url ? t('Configurada') : t('Sin configurar');
      tone = data.url ? 'ok' : 'muted';
    } else if (section === 'webhooks') {
      text = data.hosts.length
        ? t('{n} host(s) permitido(s)', { n: data.hosts.length }) : t('Sin configurar');
      tone = data.hosts.length ? 'ok' : 'muted';
    } else if (section === 'update') {
      text = !data.enabled ? t('Desactivada')
        : data.auto ? t('Automática') : t('Solo avisa');
      tone = data.enabled ? 'ok' : 'muted';
    } else {
      text = `Demo ${data.demo ? t('activado') : t('desactivado')} · mDNS ${data.mdns ? t('activado') : t('desactivado')}`;
      tone = 'muted';
    }
    if (typeof raw.connected === 'boolean') {
      text += ` · ${raw.connected ? t('● conectado') : t('○ sin conexión')}`;
      if (raw.connected) tone = 'ok';
    }
    if (typeof raw.status === 'string' && raw.status.trim()) text += ` · ${raw.status.trim()}`;
    return { text, tone };
  }

  // ---- HTML de campos ----
  const field = (label, inner, hint = '') => `<label class="field"><span>${esc(label)}</span>${inner}${
    hint ? `<small class="field-hint">${esc(hint)}</small>` : ''}</label>`;
  const textInput = (name, value, attrs = '') =>
    `<input data-field="${name}" value="${esc(value ?? '')}" autocomplete="off" spellcheck="false" ${attrs}>`;
  const numInput = (name, value, attrs = '') =>
    `<input data-field="${name}" type="number" min="0" step="any" inputmode="decimal" value="${esc(value ?? '')}" ${attrs}>`;
  function secretField({ label, name, clearName, has, clear, value, clearLabel, emptyPlaceholder }) {
    return `<div class="connection-secret">${field(label,
      `<input data-field="${name}" type="password" autocomplete="new-password" placeholder="${esc(has ? t('Guardada (vacío = conservar)') : emptyPlaceholder)}">`)}
      <p class="muted small connection-secret-state">${esc(has ? t('✓ Secreto guardado en el agente') : t('Sin secreto guardado'))}</p>
      ${has ? `<label class="check-line"><input type="checkbox" data-field="${clearName}" ${clear ? 'checked' : ''}> ${esc(clearLabel)}</label>` : ''}
    </div>`;
  }
  const checkField = (name, checked, label) =>
    `<label class="check-line connection-check"><input type="checkbox" data-field="${name}" ${checked ? 'checked' : ''}> <span>${esc(label)}</span></label>`;

  function aiHtml(data) {
    const providers = data.providers.length ? data.providers.map((p, i) => `
      <fieldset class="connection-provider" data-provider-index="${i}">
        <legend>${esc(t('Proveedor {n}', { n: i + 1 }))}${p.name ? ` · ${esc(p.name)}` : ''}</legend>
        <div class="connection-provider-head">
          <span class="connection-chip ${p.hasApiKey ? 'ok' : 'warn'}">${esc(p.hasApiKey ? t('✓ clave cargada en el agente') : t('✗ sin clave configurada'))}</span>
          <button type="button" class="danger-ghost" data-conn-remove-provider="${i}">${esc(t('Quitar proveedor'))}</button>
        </div>
        <div class="inline-fields">
          ${field(t('ID'), `<input data-provider-field="id" value="${esc(p.id)}" autocomplete="off" spellcheck="false" ${p._existing ? 'readonly' : ''} placeholder="principal">`,
            p._existing ? t('El ID identifica al proveedor y conserva su clave: en uno ya guardado no se cambia.') : '')}
          ${field(t('Nombre visible'), `<input data-provider-field="name" value="${esc(p.name)}" autocomplete="off" placeholder="OpenAI">`)}
        </div>
        ${field(t('URL base (OpenAI-compatible)'),
          `<input data-provider-field="baseUrl" value="${esc(p.baseUrl)}" autocomplete="off" spellcheck="false" placeholder="https://api.openai.com/v1">`)}
        ${field(t('Modelo'),
          `<input data-provider-field="model" value="${esc(p.model)}" autocomplete="off" spellcheck="false" placeholder="gpt-4o-mini">`)}
        <div class="connection-secret">${field(t('Clave API'),
          `<input data-provider-field="apiKey" type="password" autocomplete="new-password" placeholder="${esc(p.hasApiKey ? t('Guardada (vacío = conservar)') : t('Pegá la clave API'))}">`)}
          ${p.hasApiKey ? `<label class="check-line"><input type="checkbox" data-provider-field="clearApiKey" ${p.clearApiKey ? 'checked' : ''}> ${esc(t('Borrar la clave guardada'))}</label>` : ''}
        </div>
        <div class="inline-fields">
          ${field(t('Límite mensual de tokens'), `<input data-provider-field="monthlyTokenLimit" type="number" min="0" step="1" inputmode="numeric" value="${esc(p.monthlyTokenLimit ?? '')}">`, t('Opcional: vacío = sin límite'))}
          ${field(t('Límite mensual de pedidos'), `<input data-provider-field="monthlyRequestLimit" type="number" min="0" step="1" inputmode="numeric" value="${esc(p.monthlyRequestLimit ?? '')}">`, t('Opcional: vacío = sin límite'))}
          ${field(t('Precio entrada / 1M tokens'), `<input data-provider-field="priceInputPer1M" type="number" min="0" step="any" inputmode="decimal" value="${esc(p.priceInputPer1M ?? '')}">`, t('Opcional, para costo estimado'))}
          ${field(t('Precio salida / 1M tokens'), `<input data-provider-field="priceOutputPer1M" type="number" min="0" step="any" inputmode="decimal" value="${esc(p.priceOutputPer1M ?? '')}">`, t('Opcional, para costo estimado'))}
        </div>
        ${field(t('Moneda'), `<input data-provider-field="currency" value="${esc(p.currency)}" autocomplete="off" maxlength="8" placeholder="USD">`)}
      </fieldset>`).join('')
      : `<p class="muted small">${esc(t('Sin proveedores todavía: agregá el primero.'))}</p>`;
    return `${providers}
      <button type="button" data-conn-add-provider>${esc(t('Agregar proveedor'))}</button>
      ${field(t('Pedidos de chat por minuto'), numInput('ratePerMin', data.ratePerMin, 'min="1" step="1" inputmode="numeric"'))}
      <p class="muted small connection-help">${esc(t('Sacá la clave en la consola de tu proveedor (sección API keys). La URL base y el modelo tienen que ser los exactos de ese proveedor. La clave se guarda solo en el agente y nunca se vuelve a mostrar.'))}</p>`;
  }

  function fieldsHtml(section, data) {
    switch (section) {
      case 'ai': return aiHtml(data);
      case 'homeAssistant': return `
        ${field(t('URL de Home Assistant'), textInput('url', data.url, 'placeholder="http://192.168.1.10:8123" inputmode="url"'))}
        ${secretField({ label: t('Token de larga duración'), name: 'token', clearName: 'clearToken',
          has: data.hasToken, clear: data.clearToken, value: data.token,
          clearLabel: t('Borrar el token guardado'), emptyPlaceholder: t('Pegá el token') })}
        <p class="muted small connection-help">${esc(t('En Home Assistant: tu perfil → Seguridad → Tokens de larga duración → Crear token. Pegalo acá; no se vuelve a mostrar.'))}</p>`;
      case 'mqtt': return `
        ${field(t('URL del broker'), textInput('url', data.url, 'placeholder="mqtt://192.168.1.10:1883"'))}
        <div class="inline-fields">
          ${field(t('Usuario'), textInput('username', data.username))}
          ${field('Client ID', textInput('clientId', data.clientId, 'placeholder="deck-knj"'))}
        </div>
        ${secretField({ label: t('Contraseña'), name: 'password', clearName: 'clearPassword',
          has: data.hasPassword, clear: data.clearPassword, value: data.password,
          clearLabel: t('Borrar la contraseña guardada'), emptyPlaceholder: t('Contraseña del broker (si la pide)') })}
        ${field(t('Topics (uno por línea)'),
          `<textarea data-list-field="topics" rows="4" spellcheck="false" placeholder="casa/temperatura&#10;casa/luz/estado">${esc(data.topics.join('\n'))}</textarea>`)}
        <p class="muted small connection-help">${esc(t('Usá los datos de tu broker (ej. Mosquitto o el add-on de Home Assistant): mqtt://host:1883 o mqtts://host:8883. Usuario y contraseña son los del broker, si los pide.'))}</p>`;
      case 'slack': return `
        ${secretField({ label: t('Token del bot'), name: 'token', clearName: 'clearToken',
          has: data.hasToken, clear: data.clearToken, value: data.token,
          clearLabel: t('Borrar el token guardado'), emptyPlaceholder: 'xoxb-…' })}
        ${field(t('Canal por defecto'), textInput('channel', data.channel, 'placeholder="#general o C0123…"'))}
        <p class="muted small connection-help">${esc(t('Creá o abrí tu app en api.slack.com/apps → OAuth & Permissions y copiá el Bot User OAuth Token (xoxb-…). Invitá el bot al canal que pongas acá.'))}</p>`;
      case 'knj': return `
        ${field(t('URL del JSON de estado'), textInput('url', data.url, 'placeholder="https://…/estado.json" inputmode="url"'))}
        ${secretField({ label: t('Token Bearer (si lo pide)'), name: 'token', clearName: 'clearToken',
          has: data.hasToken, clear: data.clearToken, value: data.token,
          clearLabel: t('Borrar el token guardado'), emptyPlaceholder: t('Solo si el endpoint pide token') })}
        <p class="muted small connection-help">${esc(t('Apuntá a tu JSON de estado KNJ (CRM/bots). El token es el Bearer que exige ese endpoint; si no pide token, dejalo vacío.'))}</p>`;
      case 'webhooks': return `
        ${field(t('Hosts permitidos (uno por línea)'),
          `<textarea data-list-field="hosts" rows="4" spellcheck="false" placeholder="n8n.tudominio.com&#10;hooks.ejemplo.com:8443">${esc(data.hosts.join('\n'))}</textarea>`)}
        <p class="muted small connection-help">${esc(t('Solo host o host:puerto, sin ruta. Las reglas solo pueden hacer POST a estos hosts.'))}</p>`;
      case 'update': return `
        ${checkField('enabled', data.enabled, t('Buscar actualizaciones'))}
        ${checkField('auto', data.auto, t('Actualizar automáticamente la app de PC'))}
        ${field(t('Cada cuántas horas'), numInput('intervalHours', data.intervalHours, 'min="1" max="168" step="1" inputmode="numeric"'))}
        <p class="muted small connection-help">${esc(t('Con la automática prendida, el agente descarga la release nueva, verifica su checksum, la instala en silencio y se reinicia solo: no tenés que tocar nada. Apagada, solo avisa con el banner y el botón «Actualizar ahora». En servidor/Coolify la actualización se hace por deploy.'))}</p>
        <p class="muted small connection-help">${esc(t('La app Android no se actualiza en silencio: Android pide tu confirmación para instalar el APK nuevo.'))}</p>
        ${data.lastResult ? `<p class="muted small connection-help">${esc(data.lastResult.ok
          ? t('Última actualización: v{to} ({at})', { to: data.lastResult.to || '?', at: String(data.lastResult.at || '').slice(0, 16).replace('T', ' ') })
          : t('Último intento de actualización falló: {error}', { error: data.lastResult.error || '?' }))}</p>` : ''}
        ${data.autoStatus?.lastError ? `<p class="muted small connection-help">${esc(t('Error automático: {error} · intentos {n}/{max}', { error: data.autoStatus.lastError, n: data.autoStatus.attempts, max: data.autoStatus.maxAttempts }))}</p>` : ''}`;
      case 'system': return `
        ${checkField('demo', data.demo, t('Modo demo'))}
        ${checkField('mdns', data.mdns, t('Descubrimiento mDNS'))}
        <h3>${esc(t('Carpetas de sesiones'))}</h3>
        ${['claude', 'codex', 'opencode', 'cursor'].map((name) => field(
          { claude: 'Claude', codex: 'Codex', opencode: 'OpenCode', cursor: 'Cursor' }[name],
          `<input data-dir-field="${name}" value="${esc(data.dirs[name])}" autocomplete="off" spellcheck="false" placeholder="${esc(t('Vacío = carpeta por defecto'))}">`,
        )).join('')}
        <p class="muted small connection-help">${esc(t('Demo muestra datos de ejemplo y bloquea acciones reales. mDNS anuncia el agente en tu red local. Las carpetas son donde cada herramienta guarda sus sesiones; vacío = carpeta por defecto.'))}</p>`;
      default: return '';
    }
  }

  function cardHtml(section, mount) {
    if (loadError) {
      return `<p class="muted small">${esc(t('No se pudieron cargar las conexiones.'))}</p>
        <button type="button" data-conn-retry>${esc(t('Reintentar'))}</button>`;
    }
    if (!loaded) return `<p class="muted small">${esc(t('Cargando…'))}</p>`;
    const data = dataFor(section);
    const status = statusFor(section, data);
    const env = envEntries(section);
    const fromEnv = sourceEntries(section).some(([, k]) => k === 'env');
    const msg = messages[section];
    const isBusy = busy.has(section);
    return `
      ${mount.dataset.staticHeading ? '' : `<h2>${esc(t(TITLES[section]))}</h2>`}
      <div class="connection-chips">
        <span class="connection-chip ${status.tone}">${esc(status.text)}</span>
        <span class="connection-chip">${esc(sourceText(section))}</span>
        ${dirty.has(section) ? `<span class="connection-chip warn" data-conn-dirty-chip>${esc(t('Cambios sin guardar'))}</span>` : ''}
      </div>
      ${(env.length || fromEnv) ? `<p class="connection-env-note">${esc(env.filter(Boolean).length
        ? t('El entorno manda sobre {fields}: lo que guardes en el panel se aplicará cuando quites esa variable.', { fields: env.filter(Boolean).join(', ') })
        : t('El entorno manda en esta conexión: lo que guardes en el panel se aplicará cuando quites la variable.'))}</p>` : ''}
      <form class="connection-form" data-connection-form="${section}" novalidate>
        ${fieldsHtml(section, data)}
        ${msg ? `<p class="connection-message ${msg.kind}" role="${msg.kind === 'error' ? 'alert' : 'status'}">${esc(msg.text)}</p>` : ''}
        <div class="connection-actions">
          <button type="button" class="primary" data-conn-action="save" ${isBusy ? 'disabled' : ''}>${esc(t('Guardar'))}</button>
          <button type="button" data-conn-action="test" ${isBusy ? 'disabled' : ''}>${esc(t('Probar'))}</button>
          <button type="button" class="danger-ghost" data-conn-action="delete" ${isBusy ? 'disabled' : ''}>${esc(t('Borrar configuración'))}</button>
        </div>
      </form>`;
  }

  function globalHtml() {
    if (loadError) {
      const admin = loadError.status === 401 || loadError.status === 403;
      return `<div class="connection-global error" role="alert">
        <b>${esc(t('No se pudieron cargar las conexiones.'))}</b>
        <span>${esc(loadError.text)}</span>
        ${admin ? `<span>${esc(t('Sin acceso admin: pegá el token admin en «Teléfono y acceso» y volvé a esta sección.'))}</span>
        <button type="button" data-conn-go-phone>${esc(t('Ir a Teléfono y acceso'))}</button>` : ''}
        <button type="button" data-conn-retry>${esc(t('Reintentar'))}</button>
      </div>`;
    }
    if (!loaded) return '';
    if (state.publicMode) {
      return `<div class="connection-global warn"><span>${esc(t('Modo público/servidor: esta configuración exige token admin. Los secretos quedan en el agente, no en el navegador.'))}</span></div>`;
    }
    return `<div class="connection-global"><span>${esc(t('Los secretos se guardan solo en el agente y nunca se muestran. Dejá el campo vacío para conservar el guardado.'))}</span></div>`;
  }

  function renderSection(section) {
    document.querySelectorAll(`[data-connection-mount="${section}"]`).forEach((mount) => {
      mount.innerHTML = cardHtml(section, mount);
      // El secreto tipeado (sin guardar) se restaura por propiedad DOM,
      // nunca como atributo value en el HTML.
      const data = dataFor(section);
      for (const name of ['token', 'password']) {
        const input = mount.querySelector(`[data-field="${name}"]`);
        if (input && data[name]) input.value = data[name];
      }
      if (section === 'ai') {
        mount.querySelectorAll('[data-provider-index]').forEach((box, i) => {
          const input = box.querySelector('[data-provider-field="apiKey"]');
          if (input && data.providers[i]?.apiKey) input.value = data.providers[i].apiKey;
        });
      }
      bindMount(mount, section);
    });
  }
  function render() {
    document.querySelectorAll('[data-connection-global]').forEach((el) => {
      // El aviso general completo va en Conexiones; en IA/Sistema solo
      // errores y modo público (no repetir la ayuda en cada paso).
      el.innerHTML = (el.dataset.connectionGlobal === 'full' || loadError || state.publicMode)
        ? globalHtml() : '';
      bindGlobal(el);
    });
    for (const section of CONNECTION_SECTIONS) renderSection(section);
  }
  function bindGlobal(root) {
    root.querySelectorAll('[data-conn-retry]').forEach((b) => { b.onclick = () => load(); });
    root.querySelectorAll('[data-conn-go-phone]').forEach((b) => {
      b.onclick = () => showSection?.('phone');
    });
  }

  // ---- Lectura del formulario -> borrador ----
  function collect(section, mount) {
    const data = clone(dataFor(section));
    mount.querySelectorAll('[data-field]').forEach((input) => {
      const name = input.dataset.field;
      data[name] = input.type === 'checkbox' ? input.checked
        : input.type === 'number' ? numOrNull(input.value) : input.value;
    });
    mount.querySelectorAll('[data-list-field]').forEach((input) => {
      data[input.dataset.listField] = splitList(input.value);
    });
    mount.querySelectorAll('[data-dir-field]').forEach((input) => {
      data.dirs[input.dataset.dirField] = input.value;
    });
    if (section === 'ai') {
      data.providers = [...mount.querySelectorAll('[data-provider-index]')].map((box, i) => {
        const prev = data.providers[i] || {};
        const provider = { ...prev };
        box.querySelectorAll('[data-provider-field]').forEach((input) => {
          const name = input.dataset.providerField;
          provider[name] = input.type === 'checkbox' ? input.checked
            : input.type === 'number' ? numOrNull(input.value) : input.value;
        });
        return provider;
      });
    }
    drafts[section] = data;
    return data;
  }

  function payloadFor(section) {
    const data = dataFor(section);
    const trim = (v) => String(v ?? '').trim();
    switch (section) {
      case 'ai': return {
        ratePerMin: data.ratePerMin,
        providers: data.providers.map((p) => ({
          id: trim(p.id), name: trim(p.name), baseUrl: trim(p.baseUrl),
          model: trim(p.model), apiKey: p.clearApiKey ? '' : (p.apiKey || ''),
          clearApiKey: Boolean(p.clearApiKey && !p.apiKey),
          monthlyTokenLimit: p.monthlyTokenLimit,
          monthlyRequestLimit: p.monthlyRequestLimit,
          priceInputPer1M: p.priceInputPer1M,
          priceOutputPer1M: p.priceOutputPer1M,
          currency: trim(p.currency),
        })),
      };
      case 'homeAssistant': return { url: trim(data.url),
        token: data.clearToken ? '' : (data.token || ''),
        clearToken: Boolean(data.clearToken && !data.token) };
      case 'mqtt': return { url: trim(data.url), username: trim(data.username),
        password: data.clearPassword ? '' : (data.password || ''),
        clearPassword: Boolean(data.clearPassword && !data.password),
        clientId: trim(data.clientId),
        topics: typeof rawSection('mqtt').topics === 'string'
          ? data.topics.join(', ') : data.topics };
      case 'slack': return { token: data.clearToken ? '' : (data.token || ''),
        clearToken: Boolean(data.clearToken && !data.token),
        channel: trim(data.channel) };
      case 'knj': return { url: trim(data.url),
        token: data.clearToken ? '' : (data.token || ''),
        clearToken: Boolean(data.clearToken && !data.token) };
      case 'webhooks': return {
        hosts: typeof rawSection('webhooks').hosts === 'string'
          ? data.hosts.join(', ') : data.hosts };
      case 'update': return { enabled: Boolean(data.enabled),
        auto: Boolean(data.auto),
        intervalHours: data.intervalHours };
      case 'system': return { demo: Boolean(data.demo), mdns: Boolean(data.mdns),
        dirs: { claude: trim(data.dirs.claude), codex: trim(data.dirs.codex),
          opencode: trim(data.dirs.opencode), cursor: trim(data.dirs.cursor) } };
      default: return {};
    }
  }

  async function request(path, opts = {}) {
    try {
      const token = getAdminToken?.();
      const res = await fetch(path, {
        ...opts,
        headers: { 'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      if (!data || typeof data !== 'object') {
        data = { ok: false, error: text.trim() || `HTTP ${res.status}` };
      }
      return { status: res.status, data };
    } catch (e) {
      return { status: 0, data: { ok: false, error: e.message } };
    }
  }
  const errorText = ({ status, data }) => {
    if (Array.isArray(data?.errors) && data.errors.length) return data.errors.join(' · ');
    return data?.error || data?.message || data?.detail
      || (status ? `HTTP ${status}` : t('No se pudo'));
  };
  function successText(data, fallback) {
    const detail = [data?.message, data?.detail, data?.result, data?.status]
      .find((v) => typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'ok');
    let text = detail ? `✓ ${detail.trim()}` : fallback;
    if (data?.warning) text += ` · ${data.warning}`;
    if (data?.restartRequired) text += ` ${t('Puede hacer falta reiniciar el agente para aplicar este cambio.')}`;
    return text;
  }

  async function load() {
    const result = await request('/api/connections');
    if (result.data?.ok && result.data.connections) {
      state = {
        connections: result.data.connections || {},
        sources: result.data.sources || {},
        envOverrides: result.data.envOverrides || {},
        publicMode: Boolean(result.data.publicMode),
      };
      loaded = true;
      loadError = null;
    } else {
      loadError = { status: result.status, text: errorText(result) };
    }
    render();
    return !loadError;
  }

  async function runAction(section, action, mount) {
    if (busy.has(section)) return;
    if (action === 'delete' && !confirm(t(
      '¿Borrar la configuración de {name} guardada en el panel? Si viene del entorno, seguirá activa hasta quitar la variable.',
      { name: t(TITLES[section]) }))) return;
    collect(section, mount);
    busy.add(section);
    messages[section] = { kind: 'info', text: t(
      action === 'save' ? 'Guardando…' : action === 'test' ? 'Probando…' : 'Borrando…') };
    renderSection(section);
    const path = `/api/connections/${section}`;
    const result = action === 'save'
      ? await request(path, { method: 'PUT', body: JSON.stringify(payloadFor(section)) })
      : action === 'test'
        ? await request(`${path}/test`, { method: 'POST', body: JSON.stringify(payloadFor(section)) })
        : await request(path, { method: 'DELETE' });
    busy.delete(section);
    if (!result.data?.ok) {
      messages[section] = { kind: 'error', text: `✗ ${errorText(result)}` };
      renderSection(section);
      return;
    }
    const fallback = t(action === 'save' ? '✓ Guardado'
      : action === 'test' ? '✓ Conexión OK' : '✓ Configuración borrada');
    messages[section] = { kind: 'ok', text: successText(result.data, fallback) };
    if (action === 'test') { renderSection(section); return; }
    delete drafts[section];
    dirty.delete(section);
    // Recargar el estado autoritativo (fuente/hasSecret) sin tocar los
    // borradores de las demás tarjetas.
    const ok = await load();
    if (!ok) {
      messages[section] = { kind: 'error',
        text: `${messages[section].text} · ✗ ${loadError.text}` };
      render();
    }
    onSectionSaved?.(section);
  }

  function bindMount(mount, section) {
    bindGlobal(mount);
    const form = mount.querySelector('[data-connection-form]');
    if (!form) return;
    form.addEventListener('submit', (e) => e.preventDefault());
    const onEdit = (e) => {
      const input = e.target;
      // Secreto nuevo y «borrar guardado» se excluyen entre sí.
      const pair = { token: 'clearToken', password: 'clearPassword', apiKey: 'clearApiKey' };
      const name = input.dataset.field || input.dataset.providerField;
      const scope = input.closest('[data-provider-index]') || mount;
      if (pair[name] && input.value) {
        const clear = scope.querySelector(
          `[data-field="${pair[name]}"], [data-provider-field="${pair[name]}"]`);
        if (clear) clear.checked = false;
      }
      if (Object.values(pair).includes(name) && input.checked) {
        const secretName = Object.keys(pair).find((k) => pair[k] === name);
        const secret = scope.querySelector(
          `[data-field="${secretName}"], [data-provider-field="${secretName}"]`);
        if (secret) secret.value = '';
      }
      collect(section, mount);
      if (!dirty.has(section)) {
        dirty.add(section);
        const chips = mount.querySelector('.connection-chips');
        if (chips && !chips.querySelector('[data-conn-dirty-chip]')) {
          const chip = document.createElement('span');
          chip.className = 'connection-chip warn';
          chip.dataset.connDirtyChip = '';
          chip.textContent = t('Cambios sin guardar');
          chips.appendChild(chip);
        }
      }
    };
    form.addEventListener('input', onEdit);
    form.addEventListener('change', onEdit);
    mount.querySelectorAll('[data-conn-action]').forEach((btn) => {
      btn.onclick = () => runAction(section, btn.dataset.connAction, mount);
    });
    mount.querySelector('[data-conn-add-provider]')?.addEventListener('click', () => {
      const data = collect(section, mount);
      const ids = new Set(data.providers.map((p) => p.id));
      let n = data.providers.length + 1;
      while (ids.has(`proveedor-${n}`)) n += 1;
      data.providers.push({ id: `proveedor-${n}`, name: '', baseUrl: '', model: '',
        apiKey: '', clearApiKey: false, hasApiKey: false, monthlyTokenLimit: null,
        monthlyRequestLimit: null, priceInputPer1M: null, priceOutputPer1M: null,
        currency: '', _existing: false });
      dirty.add(section);
      renderSection(section);
      document.querySelector(
        `[data-connection-mount="ai"] [data-provider-index="${data.providers.length - 1}"] [data-provider-field="name"]`,
      )?.focus();
    });
    mount.querySelectorAll('[data-conn-remove-provider]').forEach((btn) => {
      btn.onclick = () => {
        const data = collect(section, mount);
        const [removed] = data.providers.splice(Number(btn.dataset.connRemoveProvider), 1);
        if (removed?._existing && !confirm(t(
          '¿Quitar el proveedor «{name}»? Se borra al tocar Guardar.',
          { name: removed.name || removed.id }))) {
          data.providers.splice(Number(btn.dataset.connRemoveProvider), 0, removed);
          return;
        }
        dirty.add(section);
        renderSection(section);
      };
    });
  }

  window.addEventListener('beforeunload', (e) => {
    if (dirty.size) e.preventDefault();
  });

  return { load, render, hasUnsaved: () => dirty.size > 0 };
}
