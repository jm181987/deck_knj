// Acceso a la PC del agente (v0.24.0 lectura; v0.27.0 control).
//
// Jorge: «El agente debe poder leer lo q sea de la PC». Este módulo es
// SOLO la interfaz: explorador pantalla completa + permisos por
// dispositivo en el editor. Con nivel «control» aparecen finalizar
// procesos, abrir/desinstalar programas y abrir rutas, siempre con
// confirmación (desinstalar: nombre exacto). El servidor decide
// el nivel de cada dispositivo (none/read/download/admin) y acá los
// errores se muestran tal cual llegan, con su hint.
//
// Contrato usado (Authorization: Bearer <token> si hay token):
//   GET  /api/pc/status | /api/pc/roots | /api/pc/browse?path=
//   GET  /api/pc/preview?path= | /api/pc/file?path=[&download=1]
//   POST /api/pc/search {root,query} · GET/POST cancel /api/pc/search/:id
//   GET  /api/pc/system/:section[?key=] (registry, solo Windows)
//   GET  /api/pc/permissions · PUT /api/pc/permissions/:deviceId {level}
//   PUT  /api/pc/permissions/settings {showEnvValues}
//
// Textos con t() de i18n.js: la clave es la frase en español y si falta
// traducción se muestra el español, así que la UI queda en español
// hasta que se agreguen las claves a los diccionarios.
import { t, locale } from './i18n.js?v=0.28.0';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- formato ----------
function fmtBytes(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return '—';
  if (v < 1024) return `${v} B`;
  const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let x = v / 1024;
  let i = 0;
  while (x >= 1024 && i < units.length - 1) { x /= 1024; i += 1; }
  return `${x.toLocaleString(locale(), { maximumFractionDigits: x >= 100 ? 0 : 1 })} ${units[i]}`;
}
function fmtDate(v) {
  if (v == null || v === '') return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString(locale(), {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
}
const fmtNum = (v) => (Number.isFinite(Number(v))
  ? Number(v).toLocaleString(locale()) : String(v ?? '—'));
const baseName = (p) => String(p ?? '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p ?? '');

const LEVEL_LABELS = {
  none: 'Sin acceso',
  read: 'Solo lectura total',
  download: 'Lectura + descarga',
  control: 'Lectura + descarga + control',
  admin: 'Administrador',
};
const levelLabel = (level) => t(LEVEL_LABELS[level] || String(level || 'none'));

// v0.27.2: el editor puede ser más nuevo que el agente que corre
// (instalador reemplazó los archivos pero el proceso viejo sigue en
// memoria sirviendo estáticos nuevos). Antes eso explotaba al tocar
// +Control con «Nivel inválido: control». Ahora se pregunta qué
// niveles soporta el proceso (health.pcLevels / permissions.
// supportedLevels; un agente pre-v0.27.2 no trae ninguno) y si no
// soporta control se avisa y se deshabilita el botón.
export function agentControlSupport(health, permissions) {
  const levels = permissions?.supportedLevels || permissions?.levels
    || health?.pcLevels || health?.capabilities?.pcLevels || null;
  const agentVersion = permissions?.agentVersion || permissions?.version
    || health?.version || null;
  const known = Array.isArray(levels);
  const supported = known && levels.includes('control');
  return { supported, known, levels: known ? levels : null, agentVersion,
    // Evidencia de agente viejo: declara niveles sin control, o no
    // declara ninguno pero sí su versión (health pre-v0.27.2).
    outdated: !supported && (known || Boolean(agentVersion)) };
}
export const RELEASES_LATEST_URL =
  'https://github.com/jm181987/deck_knj/releases/latest';

// Una entrada puede venir como objeto del contrato o (en resultados de
// búsqueda) como ruta suelta; se normaliza sin inventar datos.
function normEntry(raw) {
  if (typeof raw === 'string') return { name: baseName(raw), path: raw, type: 'file' };
  const e = raw || {};
  const type = e.type || e.kind
    || (e.isDirectory || e.isDir ? 'dir' : 'file');
  return {
    name: e.name || baseName(e.path),
    path: e.path || '',
    type,
    size: e.size,
    modifiedAt: e.modifiedAt ?? e.modified ?? e.mtime,
    readable: e.readable,
  };
}
const isDir = (e) => /^(dir|directory|folder|carpeta)$/i.test(String(e?.type || ''));
const entryIcon = (e) => (isDir(e) ? '📁' : /link|symlink/i.test(String(e?.type || '')) ? '🔗' : '📄');

// ---------- errores del servidor, tal cual ----------
class PcError extends Error {
  constructor(message, { hint = '', code = '', status = 0 } = {}) {
    super(message || t('Error desconocido'));
    this.hint = hint;
    this.code = code;
    this.status = status;
  }
}
function errorHtml(err) {
  const msg = err?.message || String(err ?? '');
  const hint = err?.hint ? `<div class="pcx-error-hint">${esc(err.hint)}</div>` : '';
  const code = err?.code ? ` <span class="pcx-error-code">(${esc(err.code)})</span>` : '';
  return `<div class="pcx-error" role="alert"><strong>${esc(msg)}</strong>${code}${hint}</div>`;
}

// ---------- fetch con token ----------
async function authHeaders(getToken) {
  let token = null;
  try {
    token = typeof getToken === 'function' ? await getToken() : getToken;
  } catch { token = null; }
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// JSON del contrato. Si el servidor manda {ok:false,error,hint,code}
// se lanza PcError con ese texto exacto (salvo allowOkFalse, para
// secciones del sistema que pueden traer datos parciales + error).
async function apiJson(getToken, path, { method = 'GET', body, allowOkFalse = false } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(await authHeaders(getToken)),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (e) {
    throw new PcError(`${t('No se pudo contactar al agente')}: ${e?.message || e}`);
  }
  const text = await res.text().catch(() => '');
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* no JSON */ }
  if (!res.ok || (data && data.ok === false && !allowOkFalse)) {
    throw new PcError(
      data?.error || text || `${t('Error del servidor')} (HTTP ${res.status})`,
      { hint: data?.hint || '', code: data?.code || '', status: res.status },
    );
  }
  return data ?? {};
}

// Binario (imagen/PDF inline o descarga). En error se lee el cuerpo
// para mostrar el mensaje exacto del servidor (p. ej. el 403).
async function apiBlob(getToken, path) {
  let res;
  try {
    res = await fetch(path, { headers: await authHeaders(getToken) });
  } catch (e) {
    throw new PcError(`${t('No se pudo contactar al agente')}: ${e?.message || e}`);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* no JSON */ }
    throw new PcError(
      data?.error || text || `${t('Error del servidor')} (HTTP ${res.status})`,
      { hint: data?.hint || '', code: data?.code || '', status: res.status },
    );
  }
  return res.blob();
}
const fileUrl = (path, download) =>
  `/api/pc/file?path=${encodeURIComponent(path)}${download ? '&download=1' : ''}`;

// ============================================================
// Explorador pantalla completa
// ============================================================
const TABS = [
  { id: 'files', label: 'Archivos' },
  { id: 'processes', label: 'Procesos' },
  { id: 'services', label: 'Servicios' },
  { id: 'installed', label: 'Programas' },
  { id: 'env', label: 'Entorno' },
  { id: 'network', label: 'Red y puertos' },
  { id: 'disks', label: 'Discos' },
  { id: 'logs', label: 'Logs' },
  { id: 'registry', label: 'Registro' },
];
const SECTION_ALIASES = {
  archivos: 'files', files: 'files', procesos: 'processes', processes: 'processes',
  servicios: 'services', services: 'services', programas: 'installed',
  installed: 'installed', entorno: 'env', env: 'env', red: 'network',
  network: 'network', discos: 'disks', disks: 'disks', logs: 'logs',
  registro: 'registry', registry: 'registry',
};
const SEARCH_DONE = /^(done|completed|complete|finished|cancelled|canceled|error|failed)$/i;

let activeExplorer = null;

export function openPcExplorer({ getToken, initialPath, section, registryKey } = {}) {
  if (activeExplorer) activeExplorer.close();
  const prevFocus = document.activeElement;
  const state = {
    status: null,
    roots: [],
    path: '',
    parent: null,
    entries: [],
    selectedPath: '',
    preview: null, // {path,name,...} del archivo en vista previa
    objectUrl: '',
    search: null, // job en curso o terminado
    searchRoot: '',
    searchTimer: 0,
    systemCache: new Map(),
    tab: SECTION_ALIASES[String(section || 'files').toLowerCase()] || 'files',
    closed: false,
    // v0.25.0: auto-refresh de procesos/logs y aviso de carpeta.
    systemRefreshSec: { processes: 2, logs: 2 },
    systemPaused: false,
    systemTimer: 0,
    systemLoading: false,
    folderSignature: '',
    folderTimer: 0,
    folderChanged: false,
    programs: null, programsNote: null, canControl: false,
    systemItems: [],
  };

  const overlay = document.createElement('div');
  overlay.className = 'pcx-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', t('Explorador de la PC'));
  overlay.innerHTML = `
    <div class="pcx-shell">
      <header class="pcx-head">
        <div class="pcx-title">🖥️ ${esc(t('Explorador de la PC'))}
          <span class="pcx-readonly" data-region="mode-badge">${esc(t('solo lectura'))}</span></div>
        <button type="button" class="pcx-close" data-act="close"
          aria-label="${esc(t('Cerrar'))}">×</button>
      </header>
      <div class="pcx-status" data-region="status">
        <span class="pcx-muted">${esc(t('Consultando permisos…'))}</span>
      </div>
      <nav class="pcx-tabs" role="tablist" aria-label="${esc(t('Secciones de la PC'))}">
        ${TABS.map((tab) => `<button type="button" role="tab" class="pcx-tab"
          data-tab="${tab.id}" aria-selected="${tab.id === state.tab}">${esc(t(tab.label))}</button>`).join('')}
      </nav>
      <section class="pcx-files" data-region="files">
        <div class="pcx-roots" data-region="roots"></div>
        <div class="pcx-pathrow">
          <button type="button" class="pcx-btn" data-act="up"
            title="${esc(t('Subir un nivel'))}">⬆ ${esc(t('Subir'))}</button>
          <input class="pcx-path" data-region="path" type="text" spellcheck="false"
            autocomplete="off" aria-label="${esc(t('Ruta actual'))}"
            placeholder="${esc(t('Ruta de la carpeta'))}">
          <button type="button" class="pcx-btn pcx-primary" data-act="go">${esc(t('Ir'))}</button>
          <button type="button" class="pcx-btn" data-act="refresh-files"
            title="${esc(t('Actualizar'))}">↻</button>
          <button type="button" class="pcx-btn" data-act="open-folder-pc"
            title="${esc(t('Abrir esta carpeta en la PC'))}">🖥️</button>
        </div>
        <form class="pcx-searchrow" data-region="search-form">
          <input class="pcx-search" data-region="search-query" type="search"
            autocomplete="off" aria-label="${esc(t('Buscar por nombre'))}"
            placeholder="${esc(t('Buscar por nombre en esta carpeta y subcarpetas…'))}">
          <button type="submit" class="pcx-btn pcx-primary">${esc(t('Buscar'))}</button>
        </form>
        <div data-region="search-panel"></div>
        <div data-region="folder-changed"></div>
        <div data-region="files-error"></div>
        <div class="pcx-split">
          <div class="pcx-listwrap">
            <div class="pcx-listhead" data-region="list-head"></div>
            <div class="pcx-list" data-region="list" role="list"></div>
          </div>
          <div class="pcx-preview" data-region="preview">
            <p class="pcx-muted pcx-preview-empty">${esc(t('Tocá un archivo para ver su vista previa.'))}</p>
          </div>
        </div>
      </section>
      <section class="pcx-system" data-region="system" hidden></section>
    </div>`;
  document.body.appendChild(overlay);

  const q = (sel) => overlay.querySelector(sel);
  const statusEl = q('[data-region="status"]');
  const rootsEl = q('[data-region="roots"]');
  const pathInput = q('[data-region="path"]');
  const listEl = q('[data-region="list"]');
  const listHeadEl = q('[data-region="list-head"]');
  const previewEl = q('[data-region="preview"]');
  const filesErrorEl = q('[data-region="files-error"]');
  const searchPanelEl = q('[data-region="search-panel"]');
  const folderChangedEl = q('[data-region="folder-changed"]');
  const filesEl = q('[data-region="files"]');
  const systemEl = q('[data-region="system"]');

  function revokeObjectUrl() {
    if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
    state.objectUrl = '';
  }
  function close() {
    if (state.closed) return;
    state.closed = true;
    clearTimeout(state.searchTimer);
    clearTimeout(state.systemTimer);
    clearTimeout(state.folderTimer);
    revokeObjectUrl();
    document.removeEventListener('keydown', onKeydown, true);
    overlay.remove();
    if (activeExplorer?.element === overlay) activeExplorer = null;
    if (prevFocus?.focus) prevFocus.focus();
  }
  function onKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  }
  document.addEventListener('keydown', onKeydown, true);

  // ---------- estado / permisos arriba ----------
  function renderStatus() {
    const s = state.status;
    if (!s) return;
    state.canControl = Boolean(s.canControl);
    const badge = q('[data-region="mode-badge"]');
    if (badge) badge.textContent = state.canControl
      ? t('lectura + control') : t('solo lectura');
    const chips = [
      `<span class="pcx-chip pcx-chip-level">${esc(t('Nivel'))}: <strong>${esc(levelLabel(s.level))}</strong></span>`,
      s.platform ? `<span class="pcx-chip">${esc(t('Plataforma'))}: ${esc(s.platform)}</span>` : '',
      `<span class="pcx-chip ${s.elevated ? 'pcx-chip-ok' : 'pcx-chip-warn'}">${
        s.elevated ? `✔ ${esc(t('Elevado (administrador/root)'))}`
          : `⚠ ${esc(t('Sin elevar (permisos del usuario)'))}`}</span>`,
      s.demo ? `<span class="pcx-chip pcx-chip-warn">${esc(t('Modo demo'))}</span>` : '',
    ].join('');
    const banners = [
      s.publicMode ? `<div class="pcx-banner pcx-banner-bad">${esc(t('Modo servidor/Coolify: este agente no corre en tu PC, así que nunca hay acceso a archivos. Instalá el agente en la PC para explorarla.'))}</div>` : '',
      !s.elevated && s.elevationHint
        ? `<div class="pcx-banner">${esc(t('Para leer también lo protegido por el sistema:'))} ${esc(s.elevationHint)}</div>` : '',
      s.level === 'none' && !s.publicMode
        ? `<div class="pcx-banner pcx-banner-bad">${esc(t('Este dispositivo no tiene acceso a la PC. El dueño puede darlo en el editor, en Permisos de acceso a la PC.'))}</div>` : '',
    ].join('');
    statusEl.innerHTML = `<div class="pcx-chips">${chips}</div>${banners}`;
  }

  // ---------- raíces y navegación ----------
  function renderRoots() {
    rootsEl.innerHTML = state.roots.map((r, i) =>
      `<button type="button" class="pcx-root${r.path === state.path ? ' pcx-root-active' : ''}"
        data-root="${i}" title="${esc(r.path)}">💾 ${esc(r.label || r.path)}</button>`).join('');
  }
  function renderEntries(data) {
    const total = Number(data.total);
    const shown = state.entries.length;
    listHeadEl.innerHTML = `<span>${esc(fmtNum(shown))} ${esc(t('elementos'))}${
      Number.isFinite(total) && total !== shown ? ` ${esc(t('de'))} ${esc(fmtNum(total))}` : ''}</span>${
      data.truncated ? `<span class="pcx-warn-text">⚠ ${esc(t('Lista truncada por el servidor'))}</span>` : ''}`;
    if (!shown) {
      listEl.innerHTML = `<p class="pcx-muted pcx-empty">${esc(t('Carpeta vacía.'))}</p>`;
      return;
    }
    listEl.innerHTML = state.entries.map((e, i) => `
      <button type="button" role="listitem"
        class="pcx-entry${e.path === state.selectedPath ? ' pcx-entry-selected' : ''}${e.readable === false ? ' pcx-entry-denied' : ''}"
        data-entry="${i}" title="${esc(e.path)}">
        <span class="pcx-entry-icon" aria-hidden="true">${entryIcon(e)}</span>
        <span class="pcx-entry-main">
          <span class="pcx-entry-name">${esc(e.name)}</span>
          <span class="pcx-entry-meta">${isDir(e) ? esc(t('Carpeta')) : esc(fmtBytes(e.size))}
            · ${esc(fmtDate(e.modifiedAt))}${
            e.readable === false ? ` · <span class="pcx-denied-tag">⛔ ${esc(t('sin permiso'))}</span>` : ''}</span>
        </span>
        <span class="pcx-entry-go" aria-hidden="true">${isDir(e) ? '›' : ''}</span>
      </button>`).join('');
  }
  const folderSignatureOf = (data) => JSON.stringify([
    data.path || '', data.total ?? null,
    (Array.isArray(data.entries) ? data.entries : []).map((raw) => {
      const e = normEntry(raw);
      return [e.name, e.type, e.size ?? null, e.modifiedAt ?? null];
    }),
  ]);
  function renderFolderChanged() {
    folderChangedEl.innerHTML = state.folderChanged
      ? `<div class="pcx-changed" role="status">🔄 ${esc(t('La carpeta cambió desde que la abriste.'))}
          <button type="button" class="pcx-btn pcx-primary" data-act="refresh-files">${esc(t('Actualizar'))}</button>
          <button type="button" class="pcx-btn" data-act="folder-changed-dismiss">${esc(t('Ignorar'))}</button>
        </div>` : '';
  }
  // Cada 2 s se revisa la carpeta abierta (solo pestaña Archivos y
  // panel visible): si cambió, se avisa sin pisar lista ni preview.
  function scheduleFolderWatch() {
    clearTimeout(state.folderTimer);
    if (state.closed || !state.path) return;
    state.folderTimer = setTimeout(async () => {
      if (state.closed || state.tab !== 'files' || document.hidden
        || !state.path || state.folderChanged) {
        scheduleFolderWatch();
        return;
      }
      const watchedPath = state.path;
      try {
        const data = await apiJson(getToken,
          `/api/pc/browse?path=${encodeURIComponent(watchedPath)}`);
        if (!state.closed && state.path === watchedPath
          && folderSignatureOf(data) !== state.folderSignature) {
          state.folderChanged = true;
          renderFolderChanged();
        }
      } catch { /* un fallo transitorio no avisa */ }
      scheduleFolderWatch();
    }, 2000);
  }
  async function browse(path) {
    filesErrorEl.innerHTML = '';
    listEl.innerHTML = `<p class="pcx-muted pcx-empty">${esc(t('Leyendo carpeta…'))}</p>`;
    listHeadEl.innerHTML = '';
    try {
      const data = await apiJson(getToken,
        `/api/pc/browse?path=${encodeURIComponent(path)}`);
      if (state.closed) return;
      state.path = data.path || path;
      state.parent = data.parent ?? null;
      state.entries = (Array.isArray(data.entries) ? data.entries : []).map(normEntry);
      state.folderSignature = folderSignatureOf(data);
      state.folderChanged = false;
      renderFolderChanged();
      scheduleFolderWatch();
      pathInput.value = state.path;
      q('[data-act="up"]').disabled = !state.parent;
      renderRoots();
      renderEntries(data);
    } catch (err) {
      if (state.closed) return;
      state.entries = [];
      listEl.innerHTML = '';
      filesErrorEl.innerHTML = errorHtml(err);
    }
  }

  // ---------- vista previa + descarga ----------
  function previewShell(meta, bodyHtml) {
    previewEl.innerHTML = `
      <div class="pcx-preview-head">
        <div class="pcx-preview-name" title="${esc(meta.path)}">${esc(meta.name || baseName(meta.path))}</div>
        ${state.canControl ? `<button type="button" class="pcx-btn" data-act="open-path-pc">🖥️ ${esc(t('Abrir en la PC'))}</button>` : ''}
        <button type="button" class="pcx-btn pcx-primary" data-act="download">⬇ ${esc(t('Descargar'))}</button>
      </div>
      <dl class="pcx-meta">
        <div><dt>${esc(t('Ruta'))}</dt><dd class="pcx-mono">${esc(meta.path)}</dd></div>
        <div><dt>${esc(t('Tamaño'))}</dt><dd>${esc(fmtBytes(meta.size))}</dd></div>
        <div><dt>${esc(t('Modificado'))}</dt><dd>${esc(fmtDate(meta.modifiedAt))}</dd></div>
        ${meta.mime ? `<div><dt>${esc(t('Tipo'))}</dt><dd>${esc(meta.mime)}</dd></div>` : ''}
      </dl>
      <div data-region="preview-error"></div>
      <div class="pcx-preview-body">${bodyHtml}</div>`;
  }
  async function previewFile(entry) {
    const path = entry.path;
    state.selectedPath = path;
    listEl.querySelectorAll('.pcx-entry').forEach((el) => {
      const e = state.entries[Number(el.dataset.entry)];
      el.classList.toggle('pcx-entry-selected', e?.path === path);
    });
    revokeObjectUrl();
    previewEl.innerHTML = `<p class="pcx-muted pcx-empty">${esc(t('Cargando vista previa…'))}</p>`;
    let meta;
    try {
      meta = await apiJson(getToken,
        `/api/pc/preview?path=${encodeURIComponent(path)}`);
    } catch (err) {
      if (!state.closed) {
        state.preview = { path, name: entry.name || baseName(path) };
        previewShell({ path, name: entry.name, size: entry.size, modifiedAt: entry.modifiedAt },
          errorHtml(err));
      }
      return;
    }
    if (state.closed) return;
    meta = { ...meta, path: meta.path || path, name: meta.name || entry.name || baseName(path) };
    state.preview = meta;
    if (meta.kind === 'text') {
      previewShell(meta, `${meta.truncated
        ? `<div class="pcx-banner">⚠ ${esc(t('Vista previa truncada: el archivo es más grande.'))}</div>` : ''}
        <pre class="pcx-pre" data-region="preview-text"></pre>`);
      // textContent: el contenido jamás se interpreta como HTML.
      previewEl.querySelector('[data-region="preview-text"]').textContent = meta.text ?? '';
    } else if (meta.kind === 'image' || meta.kind === 'pdf') {
      previewShell(meta, `<p class="pcx-muted pcx-empty">${esc(t('Cargando…'))}</p>`);
      try {
        const blob = await apiBlob(getToken, fileUrl(meta.path, false));
        if (state.closed || state.preview?.path !== meta.path) return;
        revokeObjectUrl();
        state.objectUrl = URL.createObjectURL(blob);
        const body = previewEl.querySelector('.pcx-preview-body');
        body.innerHTML = meta.kind === 'image'
          ? `<img class="pcx-preview-img" alt="${esc(meta.name)}">`
          : `<iframe class="pcx-preview-pdf" title="${esc(meta.name)}"></iframe>`;
        body.firstElementChild.src = state.objectUrl;
      } catch (err) {
        if (!state.closed) {
          previewEl.querySelector('[data-region="preview-error"]').innerHTML = errorHtml(err);
          previewEl.querySelector('.pcx-preview-body').innerHTML = '';
        }
      }
    } else {
      previewShell(meta, `<p class="pcx-muted pcx-empty">🧩 ${esc(t('Archivo binario: no hay vista previa. Podés descargarlo si tu nivel lo permite.'))}</p>`);
    }
    if (window.innerWidth < 860) {
      previewEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
  async function downloadPreview() {
    const meta = state.preview;
    if (!meta?.path) return;
    const btn = previewEl.querySelector('[data-act="download"]');
    const errEl = previewEl.querySelector('[data-region="preview-error"]');
    if (btn) { btn.disabled = true; btn.textContent = `⏳ ${t('Descargando…')}`; }
    if (errEl) errEl.innerHTML = '';
    try {
      const blob = await apiBlob(getToken, fileUrl(meta.path, true));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (meta.name || baseName(meta.path)).replace(/[\\/]/g, '_');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      if (btn) btn.textContent = `✔ ${t('Descargado')}`;
    } catch (err) {
      // El 403 (nivel sin descarga) se muestra con el texto exacto.
      if (errEl) errEl.innerHTML = errorHtml(err);
      if (btn) btn.textContent = `⬇ ${t('Descargar')}`;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ---------- búsqueda por nombre ----------
  function renderSearch() {
    const job = state.search;
    if (!job) { searchPanelEl.innerHTML = ''; return; }
    const running = !SEARCH_DONE.test(String(job.status || ''));
    const results = (Array.isArray(job.results) ? job.results : []).map(normEntry);
    state.searchResults = results;
    searchPanelEl.innerHTML = `
      <div class="pcx-search-panel">
        <div class="pcx-search-head">
          <strong>${running ? `🔎 ${esc(t('Buscando…'))}` : `🔎 ${esc(t('Búsqueda'))} ${esc(job.status || '')}`}</strong>
          <span>${esc(t('visitados'))}: <strong>${esc(fmtNum(job.visited ?? 0))}</strong></span>
          <span>${esc(t('encontrados'))}: <strong>${esc(fmtNum(job.found ?? results.length))}</strong></span>
          <span>${esc(t('denegados'))}: <strong>${esc(fmtNum(job.denied ?? 0))}</strong></span>
          ${job.truncated ? `<span class="pcx-warn-text">⚠ ${esc(t('resultados truncados'))}</span>` : ''}
          <span class="pcx-spacer"></span>
          ${running ? `<button type="button" class="pcx-btn" data-act="search-cancel">${esc(t('Cancelar'))}</button>` : ''}
          <button type="button" class="pcx-btn" data-act="search-close">${esc(t('Cerrar resultados'))}</button>
        </div>
        <div class="pcx-search-root">${esc(t('En'))}: <span class="pcx-mono">${esc(state.searchRoot)}</span>${
          running && job.current ? ` · ${esc(t('ahora'))}: <span class="pcx-mono">${esc(job.current)}</span>` : ''}</div>
        ${job.error ? errorHtml(new PcError(job.error, { hint: job.hint || '' })) : ''}
        <div class="pcx-search-results">
          ${results.length ? results.map((e, i) => `
            <button type="button" class="pcx-entry${e.readable === false ? ' pcx-entry-denied' : ''}"
              data-result="${i}" title="${esc(e.path)}">
              <span class="pcx-entry-icon" aria-hidden="true">${entryIcon(e)}</span>
              <span class="pcx-entry-main">
                <span class="pcx-entry-name">${esc(e.name)}</span>
                <span class="pcx-entry-meta pcx-mono">${esc(e.path)}${
                  e.readable === false ? ` · <span class="pcx-denied-tag">⛔ ${esc(t('sin permiso'))}</span>` : ''}</span>
              </span>
              <span class="pcx-entry-go" aria-hidden="true">›</span>
            </button>`).join('')
          : `<p class="pcx-muted pcx-empty">${running
              ? esc(t('Todavía sin resultados…')) : esc(t('Sin resultados.'))}</p>`}
        </div>
      </div>`;
  }
  async function pollSearch(id) {
    try {
      const data = await apiJson(getToken, `/api/pc/search/${encodeURIComponent(id)}`);
      if (state.closed || state.search?.id !== id) return;
      state.search = data.job || data;
      renderSearch();
      if (!SEARCH_DONE.test(String(state.search.status || ''))) {
        state.searchTimer = setTimeout(() => pollSearch(id), 700);
      }
    } catch (err) {
      if (state.closed) return;
      searchPanelEl.innerHTML = errorHtml(err);
    }
  }
  async function startSearch(query) {
    const root = state.path || state.roots[0]?.path || '';
    if (!root) {
      searchPanelEl.innerHTML = errorHtml(new PcError(
        t('Primero abrí una carpeta o una raíz para buscar adentro.')));
      return;
    }
    clearTimeout(state.searchTimer);
    state.searchRoot = root;
    searchPanelEl.innerHTML = `<p class="pcx-muted pcx-empty">${esc(t('Iniciando búsqueda…'))}</p>`;
    try {
      const data = await apiJson(getToken, '/api/pc/search',
        { method: 'POST', body: { root, query } });
      if (state.closed) return;
      state.search = data.job || data;
      renderSearch();
      if (state.search.id && !SEARCH_DONE.test(String(state.search.status || ''))) {
        state.searchTimer = setTimeout(() => pollSearch(state.search.id), 400);
      }
    } catch (err) {
      if (!state.closed) searchPanelEl.innerHTML = errorHtml(err);
    }
  }
  async function cancelSearch() {
    const id = state.search?.id;
    if (!id) return;
    clearTimeout(state.searchTimer);
    try {
      const data = await apiJson(getToken,
        `/api/pc/search/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: {} });
      if (state.closed) return;
      state.search = data.job || { ...state.search, status: 'cancelled' };
      renderSearch();
    } catch (err) {
      if (!state.closed) searchPanelEl.innerHTML = errorHtml(err);
    }
  }


  // ---------- control de PC (v0.27.0) ----------
  // Confirmaciones en el panel: nada se ejecuta sin este paso.
  function confirmModal({ title, bodyHtml, confirmLabel, danger = false,
    requireText = null }) {
    return new Promise((resolve) => {
      const back = document.createElement('div');
      back.className = 'pcx-modal-back';
      back.innerHTML = `<div class="pcx-modal" role="alertdialog" aria-modal="true">
        <h3>${esc(title)}</h3>
        <div>${bodyHtml}</div>
        ${requireText ? `<label>${esc(t('Escribí el nombre exacto para confirmar:'))}
          <input type="text" data-region="confirm-text" autocomplete="off"
            placeholder="${esc(requireText)}"></label>` : ''}
        <div data-region="modal-error"></div>
        <div class="pcx-modal-actions">
          <button type="button" class="pcx-btn" data-act="cancel">${esc(t('Cancelar'))}</button>
          <button type="button" class="pcx-btn ${danger ? 'pcx-danger' : 'pcx-primary'}"
            data-act="confirm" ${requireText ? 'disabled' : ''}>${esc(confirmLabel)}</button>
        </div></div>`;
      overlay.appendChild(back);
      const confirmBtn = back.querySelector('[data-act="confirm"]');
      const textInput = back.querySelector('[data-region="confirm-text"]');
      textInput?.addEventListener('input', () => {
        confirmBtn.disabled = textInput.value !== requireText;
      });
      const done = (value) => { back.remove(); resolve(value); };
      back.querySelector('[data-act="cancel"]').onclick = () => done(null);
      back.addEventListener('click', (e) => { if (e.target === back) done(null); });
      confirmBtn.onclick = () => done({
        tree: back.querySelector('[data-region="opt-tree"]')?.checked || false,
        force: back.querySelector('[data-region="opt-force"]')?.checked ?? true,
        silent: back.querySelector('[data-region="opt-silent"]')?.checked || false,
        confirmText: textInput?.value || null,
        setError: (err) => {
          back.querySelector('[data-region="modal-error"]').innerHTML = errorHtml(err);
          confirmBtn.disabled = false;
        },
        keepOpen: true,
        close: () => back.remove(),
      });
      (textInput || confirmBtn).focus();
    });
  }
  async function killFlow(item) {
    const choice = await confirmModal({
      title: t('Finalizar proceso'),
      bodyHtml: `<p>${esc(t('¿Finalizar'))} <strong>${esc(item.name)}</strong>
        (PID ${esc(item.pid)})?</p>
        <label><input type="checkbox" data-region="opt-tree">
          <span>${esc(t('También finalizar sus procesos hijos (árbol completo)'))}</span></label>
        <label><input type="checkbox" data-region="opt-force" checked>
          <span>${esc(t('Forzar (si no, se le pide que se cierre)'))}</span></label>`,
      confirmLabel: t('Finalizar'), danger: true,
    });
    if (!choice) return;
    try {
      const r = await apiJson(getToken, '/api/pc/process/kill', {
        method: 'POST',
        body: { pid: item.pid, name: item.name, confirm: true,
          tree: choice.tree, force: choice.force },
      });
      choice.close();
      state.systemCache.delete('processes');
      loadSystem('processes', { force: true });
      systemEl.insertAdjacentHTML('afterbegin',
        `<div class="pcx-banner">✔ ${esc(r.label || t('Proceso finalizado.'))}</div>`);
    } catch (err) { choice.setError(err); }
  }
  async function openProgramFlow(program) {
    const choice = await confirmModal({
      title: t('Abrir programa'),
      bodyHtml: `<p>${esc(t('¿Abrir'))} <strong>${esc(program.name)}</strong>
        ${esc(t('en la PC?'))}</p>`,
      confirmLabel: t('Abrir en la PC'),
    });
    if (!choice) return;
    try {
      const r = await apiJson(getToken, '/api/pc/programs/open', {
        method: 'POST', body: { id: program.id, confirm: true },
      });
      choice.close();
      systemEl.insertAdjacentHTML('afterbegin',
        `<div class="pcx-banner">✔ ${esc(r.label || t('Abriendo en la PC…'))}</div>`);
    } catch (err) { choice.setError(err); }
  }
  async function uninstallFlow(program) {
    const choice = await confirmModal({
      title: t('Desinstalar programa'),
      bodyHtml: `<p>${esc(t('Vas a desinstalar'))} <strong>${esc(program.name)}</strong>
        ${program.version ? `(${esc(program.version)})` : ''}.
        ${esc(t('Se abrirá el desinstalador en la PC; esta acción no se puede deshacer desde Deck KNJ.'))}</p>
        ${program.silentAvailable ? `<label><input type="checkbox" data-region="opt-silent">
          <span>${esc(t('Desinstalación silenciosa (sin ventana del desinstalador)'))}</span></label>` : ''}`,
      confirmLabel: t('Desinstalar'), danger: true,
      requireText: program.name,
    });
    if (!choice) return;
    try {
      const r = await apiJson(getToken, '/api/pc/programs/uninstall', {
        method: 'POST',
        body: { id: program.id, confirmName: choice.confirmText,
          silent: choice.silent },
      });
      choice.close();
      let job = r.job;
      systemEl.insertAdjacentHTML('afterbegin',
        `<div class="pcx-banner" data-region="uninstall-progress">⏳ ${esc(job?.label || t('Desinstalando…'))}</div>`);
      const banner = systemEl.querySelector('[data-region="uninstall-progress"]');
      // Progreso: consultar el job hasta que termine y refrescar lista.
      for (let i = 0; i < 900 && job?.status === 'running'; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (state.closed) return;
        const poll = await apiJson(getToken,
          `/api/pc/jobs/${encodeURIComponent(job.id)}`).catch(() => null);
        if (poll?.job) job = poll.job;
        if (banner && job) banner.textContent = `⏳ ${job.label}`;
      }
      if (banner && job) {
        banner.textContent = `${job.ok ? '✔' : '✗'} ${job.label}`;
      }
      state.programs = null;
      if (state.tab === 'installed') loadPrograms({ force: true });
    } catch (err) { choice.setError(err); }
  }
  async function openPathFlow(path, name) {
    const dangerous = /\.(exe|bat|cmd|ps1|vbs|js|jse|wsf|wsh|scr|com|pif|hta|msi|sh|bash|zsh|app|lnk|url)$/i
      .test(name || '');
    const choice = await confirmModal({
      title: t('Abrir en la PC'),
      bodyHtml: `<p>${esc(t('¿Abrir'))} <strong>${esc(name)}</strong>
        ${esc(t('con la aplicación predeterminada de la PC?'))}</p>
        <p class="pcx-mono">${esc(path)}</p>`,
      confirmLabel: t('Abrir en la PC'),
      requireText: dangerous ? name : null,
    });
    if (!choice) return;
    try {
      const r = await apiJson(getToken, '/api/pc/open-path', {
        method: 'POST',
        body: { path, confirm: true, confirmName: choice.confirmText },
      });
      choice.close();
      filesErrorEl.innerHTML =
        `<div class="pcx-banner">✔ ${esc(r.label || t('Abriendo en la PC…'))}</div>`;
    } catch (err) { choice.setError(err); }
  }
  // Programas instalados con buscador + Abrir/Desinstalar.
  async function loadPrograms({ force = false } = {}) {
    if (!force && state.programs) { renderPrograms(); return; }
    systemEl.innerHTML = `<p class="pcx-muted pcx-empty">${esc(t('Leyendo'))} ${esc(t('programas'))}…</p>`;
    try {
      const data = await apiJson(getToken, '/api/pc/programs');
      if (state.closed || state.tab !== 'installed') return;
      state.programs = data.items || [];
      state.programsNote = data.note || null;
      state.canControl = Boolean(data.canControl);
      renderPrograms();
    } catch (err) {
      if (!state.closed && state.tab === 'installed') {
        systemEl.innerHTML = errorHtml(err);
      }
    }
  }
  function renderPrograms(filter = '') {
    const items = state.programs || [];
    const q = filter.trim().toLowerCase();
    const rows = items.filter((p) => !q
      || `${p.name} ${p.publisher || ''} ${p.version || ''}`.toLowerCase().includes(q));
    systemEl.innerHTML = `
      <div class="pcx-system-head">
        <strong>${esc(t('Programas'))}</strong>
        <span class="pcx-muted">${esc(fmtNum(items.length))} ${esc(t('elementos'))}</span>
        <span class="pcx-spacer"></span>
        <input class="pcx-filter" data-region="programs-filter" type="search"
          autocomplete="off" value="${esc(filter)}"
          placeholder="${esc(t('Buscar programa…'))}" aria-label="${esc(t('Buscar programa'))}">
        <button type="button" class="pcx-btn" data-act="programs-refresh">↻ ${esc(t('Actualizar'))}</button>
      </div>
      ${state.programsNote ? `<div class="pcx-banner">${esc(state.programsNote)}</div>` : ''}
      ${!state.canControl ? `<div class="pcx-banner">${esc(t('Este teléfono no tiene permiso de control: solo puede ver la lista. El dueño lo activa en el editor → Permisos de la PC → «Lectura + descarga + control».'))}</div>` : ''}
      <div class="pcx-system-body"><div>
      ${rows.length ? rows.map((p) => {
        const idx = items.indexOf(p);
        return `<div class="pcx-program">
          <div class="pcx-program-main">
            <div class="pcx-program-name">${esc(p.name)}</div>
            <div class="pcx-program-meta">${esc([p.version, p.publisher]
              .filter(Boolean).join(' · ') || '—')}${p.protected
              ? ` · ⛔ ${esc(t('protegido'))}` : ''}${p.uninstallNote
              ? `<br>${esc(p.uninstallNote)}` : ''}</div>
          </div>
          <div class="pcx-row-actions">
            <button type="button" class="pcx-btn pcx-primary" data-open-program="${idx}"
              ${state.canControl && p.canOpen ? '' : 'disabled'}>${esc(t('Abrir'))}</button>
            <button type="button" class="pcx-btn pcx-danger" data-uninstall-program="${idx}"
              ${state.canControl && p.canUninstall ? '' : 'disabled'}>${esc(t('Desinstalar'))}</button>
          </div></div>`;
      }).join('') : `<p class="pcx-muted pcx-empty">${esc(t('Nada coincide con el filtro.'))}</p>`}
      </div></div>`;
    const filterEl = systemEl.querySelector('[data-region="programs-filter"]');
    filterEl?.addEventListener('input', () => {
      const pos = filterEl.selectionStart;
      renderPrograms(filterEl.value);
      const next = systemEl.querySelector('[data-region="programs-filter"]');
      next?.focus();
      next?.setSelectionRange(pos, pos);
    });
    systemEl.querySelector('[data-act="programs-refresh"]')
      ?.addEventListener('click', () => loadPrograms({ force: true }));
    systemEl.querySelectorAll('[data-open-program]').forEach((btn) =>
      btn.addEventListener('click', () =>
        openProgramFlow(items[Number(btn.dataset.openProgram)])));
    systemEl.querySelectorAll('[data-uninstall-program]').forEach((btn) =>
      btn.addEventListener('click', () =>
        uninstallFlow(items[Number(btn.dataset.uninstallProgram)])));
  }

  // ---------- secciones del sistema ----------
  const cellText = (v) => {
    if (v == null) return '—';
    if (typeof v === 'boolean') return v ? t('Sí') : t('No');
    if (Array.isArray(v)) return v.map(cellText).join(', ');
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  };
  function renderSystemTable(items, filter, sectionId = '') {
    const rows = items.filter((item) => !filter
      || JSON.stringify(item).toLowerCase().includes(filter));
    if (!items.length) return `<p class="pcx-muted pcx-empty">${esc(t('Sin datos.'))}</p>`;
    if (!rows.length) return `<p class="pcx-muted pcx-empty">${esc(t('Nada coincide con el filtro.'))}</p>`;
    const cols = [...new Set(items.flatMap((item) =>
      (item && typeof item === 'object' ? Object.keys(item) : ['valor'])))];
    const showKill = sectionId === 'processes' && state.canControl;
    return `<div class="pcx-tablewrap"><table class="pcx-table">
      <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}${
        showKill ? `<th>${esc(t('Acción'))}</th>` : ''}</tr></thead>
      <tbody>${rows.map((item) => `<tr>${cols.map((c) => {
        const v = item && typeof item === 'object' ? item[c] : item;
        const text = cellText(v);
        return `<td title="${esc(text)}">${esc(text)}</td>`;
      }).join('')}${showKill ? `<td><button type="button"
        class="pcx-btn pcx-danger" data-kill="${items.indexOf(item)}"
        ${item.pid == null ? 'disabled' : ''}>${esc(t('Finalizar'))}</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  }
  function scheduleSystemRefresh(sectionId) {
    clearTimeout(state.systemTimer);
    const sec = state.systemRefreshSec[sectionId] || 0;
    if (state.closed || state.systemPaused || !sec
      || !['processes', 'logs'].includes(sectionId)) return;
    state.systemTimer = setTimeout(() => {
      if (state.closed || state.tab !== sectionId || state.systemPaused) return;
      if (document.hidden) { scheduleSystemRefresh(sectionId); return; }
      loadSystem(sectionId, { force: true, auto: true });
    }, sec * 1000);
  }
  async function loadSystem(sectionId, { force = false, key = '', auto = false } = {}) {
    if (sectionId === 'installed') { loadPrograms({ force }); return; }
    if (state.systemLoading && auto) { scheduleSystemRefresh(sectionId); return; }
    const tab = TABS.find((x) => x.id === sectionId);
    const isWindows = /win/i.test(String(state.status?.platform || ''));
    if (sectionId === 'registry' && state.status?.platform && !isWindows) {
      systemEl.innerHTML = `<div class="pcx-banner">🪟 ${esc(t('El Registro solo existe en Windows. Esta PC es'))} ${esc(state.status.platform)}.</div>`;
      return;
    }
    if (sectionId === 'registry' && !key) key = registryKey || 'HKLM\\SOFTWARE';
    const cacheKey = sectionId === 'registry' ? `registry:${key}` : sectionId;
    if (!force && state.systemCache.has(cacheKey)) {
      renderSystem(sectionId, state.systemCache.get(cacheKey), key);
      scheduleSystemRefresh(sectionId);
      return;
    }
    // Auto-refresh sin perder filtro ni posición de la tabla.
    const keepFilter = auto
      ? systemEl.querySelector('[data-region="system-filter"]')?.value || '' : '';
    const keepScroll = auto
      ? systemEl.querySelector('.pcx-tablewrap')?.scrollTop || 0 : 0;
    if (!auto) {
      systemEl.innerHTML = `<p class="pcx-muted pcx-empty">${esc(t('Leyendo'))} ${esc(t(tab.label).toLowerCase())}…</p>`;
    }
    state.systemLoading = true;
    try {
      const qs = sectionId === 'registry' && key ? `?key=${encodeURIComponent(key)}` : '';
      const data = await apiJson(getToken, `/api/pc/system/${sectionId}${qs}`,
        { allowOkFalse: true });
      if (state.closed || state.tab !== sectionId) return;
      state.systemCache.set(cacheKey, data);
      renderSystem(sectionId, data, key, { filter: keepFilter, scroll: keepScroll });
    } catch (err) {
      if (!state.closed && state.tab === sectionId && !auto) {
        systemEl.innerHTML = errorHtml(err);
      }
    } finally {
      state.systemLoading = false;
      if (state.tab === sectionId) scheduleSystemRefresh(sectionId);
    }
  }
  function wireKillButtons(items) {
    systemEl.querySelectorAll('[data-kill]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const item = items[Number(btn.dataset.kill)];
        if (item) killFlow(item);
      }));
  }
  function renderSystem(sectionId, data, key, keep = {}) {
    state.systemItems = Array.isArray(data.items) ? data.items : [];
    const tab = TABS.find((x) => x.id === sectionId);
    const items = Array.isArray(data.items) ? data.items : null;
    systemEl.innerHTML = `
      <div class="pcx-system-head">
        <strong>${esc(t(tab.label))}</strong>
        ${items ? `<span class="pcx-muted">${esc(fmtNum(items.length))} ${esc(t('elementos'))}</span>` : ''}
        <span class="pcx-spacer"></span>
        ${items ? `<input class="pcx-filter" data-region="system-filter" type="search"
          autocomplete="off" placeholder="${esc(t('Filtrar…'))}"
          aria-label="${esc(t('Filtrar'))}">` : ''}
        ${['processes', 'logs'].includes(sectionId) ? `
        <span class="pcx-live-controls">
          <label>${esc(t('Auto-actualizar'))}
            <select data-region="system-refresh-sec" aria-label="${esc(t('Auto-actualizar cada'))}">
              ${[1, 2, 5].map((sec) => `<option value="${sec}"${
                (state.systemRefreshSec[sectionId] || 2) === sec ? ' selected' : ''}>${sec} s</option>`).join('')}
              <option value="0"${!state.systemRefreshSec[sectionId] ? ' selected' : ''}>${esc(t('No'))}</option>
            </select></label>
          <button type="button" class="pcx-btn" data-act="system-pause">${
            state.systemPaused ? esc(t('Seguir')) : esc(t('Pausar'))}</button>
        </span>` : ''}
        <button type="button" class="pcx-btn" data-act="system-refresh">↻ ${esc(t('Actualizar'))}</button>
      </div>
      ${sectionId === 'registry' ? `
        <form class="pcx-registry-row" data-region="registry-form">
          <input class="pcx-mono" data-region="registry-key" type="text" spellcheck="false"
            autocomplete="off" value="${esc(key || 'HKLM\\SOFTWARE')}"
            aria-label="${esc(t('Clave del Registro'))}"
            placeholder="HKLM\\SOFTWARE\\...">
          <button type="submit" class="pcx-btn pcx-primary">${esc(t('Consultar'))}</button>
        </form>` : ''}
      ${data.note ? `<div class="pcx-banner">${esc(data.note)}</div>` : ''}
      ${data.error ? errorHtml(new PcError(data.error, { hint: data.hint || '', code: data.code || '' })) : ''}
      <div class="pcx-system-body" data-region="system-body">
        ${items ? renderSystemTable(items, (keep.filter || '').trim().toLowerCase(), sectionId) : ''}
        ${data.text ? `<pre class="pcx-pre pcx-pre-tall" data-region="system-text"></pre>` : ''}
        ${!items && !data.text && !data.error
          ? `<p class="pcx-muted pcx-empty">${esc(t('Sin datos.'))}</p>` : ''}
      </div>`;
    if (data.text) {
      systemEl.querySelector('[data-region="system-text"]').textContent = data.text;
    }
    const filterEl = systemEl.querySelector('[data-region="system-filter"]');
    if (filterEl && keep.filter) filterEl.value = keep.filter;
    const tableWrap = systemEl.querySelector('.pcx-tablewrap');
    if (tableWrap && keep.scroll) tableWrap.scrollTop = keep.scroll;
    systemEl.querySelector('[data-region="system-refresh-sec"]')
      ?.addEventListener('change', (e) => {
        state.systemRefreshSec[sectionId] = Number(e.target.value) || 0;
        scheduleSystemRefresh(sectionId);
      });
    systemEl.querySelector('[data-act="system-pause"]')
      ?.addEventListener('click', () => {
        state.systemPaused = !state.systemPaused;
        if (state.systemPaused) clearTimeout(state.systemTimer);
        renderSystem(sectionId, data, key, keep);
        scheduleSystemRefresh(sectionId);
      });
    filterEl?.addEventListener('input', () => {
      const body = systemEl.querySelector('[data-region="system-body"]');
      if (body && items) body.innerHTML = renderSystemTable(items, filterEl.value.trim().toLowerCase(), sectionId); wireKillButtons(items);
    });
    systemEl.querySelector('[data-act="system-refresh"]')
      ?.addEventListener('click', () => loadSystem(sectionId, { force: true, key }));
    wireKillButtons(state.systemItems);
    systemEl.querySelector('[data-region="registry-form"]')
      ?.addEventListener('submit', (e) => {
        e.preventDefault();
        const k = systemEl.querySelector('[data-region="registry-key"]').value.trim();
        loadSystem('registry', { force: true, key: k });
      });
  }
  function switchTab(tabId) {
    clearTimeout(state.systemTimer);
    state.tab = tabId;
    overlay.querySelectorAll('.pcx-tab').forEach((el) =>
      el.setAttribute('aria-selected', String(el.dataset.tab === tabId)));
    filesEl.hidden = tabId !== 'files';
    systemEl.hidden = tabId === 'files';
    if (tabId !== 'files') loadSystem(tabId);
  }

  // ---------- eventos ----------
  overlay.addEventListener('click', (e) => {
    const tabEl = e.target.closest('[data-tab]');
    if (tabEl) { switchTab(tabEl.dataset.tab); return; }
    const rootEl = e.target.closest('[data-root]');
    if (rootEl) { browse(state.roots[Number(rootEl.dataset.root)].path); return; }
    const entryEl = e.target.closest('[data-entry]');
    if (entryEl) {
      const entry = state.entries[Number(entryEl.dataset.entry)];
      if (entry) { if (isDir(entry)) browse(entry.path); else previewFile(entry); }
      return;
    }
    const resultEl = e.target.closest('[data-result]');
    if (resultEl) {
      const entry = state.searchResults?.[Number(resultEl.dataset.result)];
      if (entry) {
        switchTab('files');
        if (isDir(entry)) browse(entry.path); else previewFile(entry);
      }
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') close();
    else if (act === 'up' && state.parent) browse(state.parent);
    else if (act === 'go') { const p = pathInput.value.trim(); if (p) browse(p); }
    else if (act === 'refresh-files') { if (state.path) browse(state.path); }
    else if (act === 'folder-changed-dismiss') {
      state.folderChanged = false;
      renderFolderChanged();
      // Aceptar el estado actual como nueva referencia para no
      // volver a avisar por el mismo cambio.
      const watchedPath = state.path;
      apiJson(getToken, `/api/pc/browse?path=${encodeURIComponent(watchedPath)}`)
        .then((data) => {
          if (state.path === watchedPath) state.folderSignature = folderSignatureOf(data);
        }).catch(() => {})
        .finally(() => scheduleFolderWatch());
    }
    else if (act === 'download') downloadPreview();
    else if (act === 'open-path-pc' && state.preview?.path) {
      openPathFlow(state.preview.path, state.preview.name || baseName(state.preview.path));
    }
    else if (act === 'open-folder-pc' && state.path) {
      if (!state.canControl) {
        filesErrorEl.innerHTML = errorHtml(new PcError(
          t('Este teléfono no tiene permiso de control de la PC. El dueño lo activa en el editor → Permisos de la PC.')));
      } else openPathFlow(state.path, baseName(state.path) || state.path);
    }
    else if (act === 'search-cancel') cancelSearch();
    else if (act === 'search-close') {
      clearTimeout(state.searchTimer);
      state.search = null;
      renderSearch();
    }
  });
  pathInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); const p = pathInput.value.trim(); if (p) browse(p); }
  });
  q('[data-region="search-form"]').addEventListener('submit', (e) => {
    e.preventDefault();
    const query = q('[data-region="search-query"]').value.trim();
    if (query) startSearch(query);
  });

  // ---------- arranque ----------
  (async () => {
    try {
      state.status = await apiJson(getToken, '/api/pc/status');
    } catch (err) {
      if (!state.closed) statusEl.innerHTML = errorHtml(err);
    }
    if (state.closed) return;
    renderStatus();
    try {
      const data = await apiJson(getToken, '/api/pc/roots');
      state.roots = (Array.isArray(data.roots) ? data.roots : [])
        .filter((r) => r && r.path);
    } catch (err) {
      if (!state.closed) filesErrorEl.innerHTML = errorHtml(err);
    }
    if (state.closed) return;
    renderRoots();
    const startPath = initialPath || state.roots[0]?.path || '';
    if (startPath) browse(startPath);
    else if (!filesErrorEl.innerHTML) {
      listEl.innerHTML = `<p class="pcx-muted pcx-empty">${esc(t('Sin raíces disponibles. Escribí una ruta y tocá Ir.'))}</p>`;
    }
    if (state.tab !== 'files') switchTab(state.tab);
  })();

  q('[data-act="close"]').focus();
  activeExplorer = { close, element: overlay };
  return activeExplorer;
}

// ============================================================
// Permisos por dispositivo (editor, solo admin)
// ============================================================
function avatarHtml(avatar, name) {
  const a = String(avatar ?? '').trim();
  if (/^(https?:\/\/|data:image\/|\/)/.test(a)) {
    return `<img class="pcx-avatar" src="${esc(a)}" alt="">`;
  }
  return `<span class="pcx-avatar pcx-avatar-text" aria-hidden="true">${
    esc(a && a.length <= 4 ? a : (String(name || '?').trim()[0] || '?').toUpperCase())}</span>`;
}

export function mountPcPermissions(el, { getToken } = {}) {
  if (!el) return { refresh: async () => {}, destroy: () => {} };
  let destroyed = false;
  let data = null;
  let agentInfo = null; // agentControlSupport(health, permissions)

  const flash = (kind, text) =>
    `<div class="pcx-flash pcx-flash-${kind}" role="status">${esc(text)}</div>`;

  function render(flashHtml = '') {
    if (destroyed || !data) return;
    const devices = Array.isArray(data.devices) ? data.devices : [];
    const audit = Array.isArray(data.audit) ? data.audit : [];
    const locked = Boolean(data.publicMode || data.demo);
    const agentOutdated = Boolean(agentInfo?.outdated) && !locked;
    el.innerHTML = `
    <div class="pcx-perms">
      <p class="pcx-perms-intro">${esc(t('Cada dispositivo pareado tiene su propio nivel para esta PC. Lectura y descarga son permisos aparte; «Lectura + descarga + control» suma finalizar procesos, abrir y desinstalar programas (siempre con confirmación en el teléfono, desinstalar con nombre exacto). Nadie puede borrar ni editar archivos desde el explorador.'))}</p>
      ${locked ? `<div class="pcx-banner pcx-banner-bad">☁️ ${esc(t('Estás en el editor del servidor, no en el de tu PC: acá no se pueden dar permisos de control. Abrí el editor local en la PC:'))} <a href="http://localhost:8766/editor" target="_blank" rel="noopener">http://localhost:8766/editor</a> ${esc(t('(con el agente Deck KNJ corriendo en esa PC).'))}</div>` : ''}
      ${agentOutdated ? `<div class="pcx-banner pcx-banner-bad" role="alert">⚠ ${esc(t('Tu agente es v{version} y no soporta control: actualizalo.', { version: agentInfo.agentVersion || '?' }))} ${esc(t('El editor ya es nuevo, pero el proceso del agente que corre en la PC es anterior (quedó en memoria tras actualizar los archivos). Hasta actualizarlo o reiniciarlo, el nivel +Control queda deshabilitado; lectura y descarga siguen funcionando.'))}
        <div class="pcx-perms-actions">
          <button type="button" class="pcx-btn pcx-primary" data-act="update-agent">⬆ ${esc(t('Actualizar ahora'))}</button>
          <a class="pcx-btn" href="${RELEASES_LATEST_URL}" target="_blank" rel="noopener">⬇ ${esc(t('Descargar la última versión'))}</a>
          <span data-region="update-agent-msg" role="status"></span>
        </div>
        <small>${esc(t('Si ya actualizaste, cerrá Deck KNJ desde la bandeja (Salir) y volvé a abrirlo: al arrancar toma la versión nueva.'))}</small>
      </div>` : ''}
      <div class="pcx-chips">
        ${data.platform ? `<span class="pcx-chip">${esc(t('Plataforma'))}: ${esc(data.platform)}</span>` : ''}
        <span class="pcx-chip ${data.elevated ? 'pcx-chip-ok' : 'pcx-chip-warn'}">${
          data.elevated ? `✔ ${esc(t('Agente elevado (administrador/root): puede leer también lo protegido por el sistema'))}`
            : `⚠ ${esc(t('Agente sin elevar: lee lo que puede leer tu usuario'))}`}</span>
      </div>
      ${!data.elevated ? `<div class="pcx-banner">${esc(t('Cómo elevarlo:'))} ${
        esc(data.elevationHint || t('cerrá el agente y volvé a abrirlo como administrador (Windows) o con sudo (Linux/macOS).'))}</div>` : ''}
      <div data-region="perms-flash">${flashHtml}</div>
      <div class="pcx-perms-actions">
        <button type="button" class="pcx-btn pcx-primary" data-act="open-explorer">🖥️ ${esc(t('Abrir explorador de la PC'))}</button>
        <button type="button" class="pcx-btn" data-act="grant-all" ${locked || !devices.length ? 'disabled' : ''}>⬇ ${esc(t('Dar lectura+descarga a todos'))}</button>
        <button type="button" class="pcx-btn" data-act="refresh">↻ ${esc(t('Actualizar'))}</button>
      </div>
      <h4 class="pcx-perms-h">${esc(t('Dispositivos pareados'))}</h4>
      ${devices.length ? `<div class="pcx-devices">${devices.map((d, i) => `
        <div class="pcx-device" data-device-row="${i}">
          ${avatarHtml(d.avatar, d.name)}
          <div class="pcx-device-main">
            <div class="pcx-device-name">${esc(d.name || d.id)}</div>
            <div class="pcx-device-meta">${esc(t('Última vez'))}: ${esc(fmtDate(d.lastSeenAt))}
              · <span class="pcx-mono">${esc(d.id)}</span></div>
            <div class="pcx-device-msg" data-region="device-msg" role="status"></div>
          </div>
          ${d.level === 'admin'
            ? `<div class="pcx-admin-note">✔ ${esc(t('Administrador: ya tiene control total de la PC.'))}</div>`
            : `<div class="pcx-level-seg" role="group" aria-label="${esc(t('Nivel de acceso de'))} ${esc(d.name || d.id)}">
            ${[['none','Sin acceso'],['read','Lectura'],['download','Descarga'],['control','+Control']].map(([level,label]) => {
              const blockedLevel = agentOutdated && level === 'control';
              return `<button type="button" class="pcx-seg-btn${d.level === level ? ' on' : ''}" data-level-btn="${level}" data-device="${i}" aria-pressed="${d.level === level}" ${locked || blockedLevel ? 'disabled' : ''}${blockedLevel ? ` title="${esc(t('Tu agente no soporta control: actualizalo.'))}"` : ''}>${esc(t(label))}</button>`;
            }).join('')}
          </div>`}
        </div>`).join('')}</div>`
      : `<p class="pcx-muted">${esc(t('Todavía no hay dispositivos pareados.'))}</p>`}
      <label class="pcx-toggle">
        <input type="checkbox" data-region="show-env" ${data.showEnvValues ? 'checked' : ''} ${locked ? 'disabled' : ''}>
        <span>${esc(t('Mostrar valores sensibles del entorno'))}
          <small>${esc(t('Si está apagado, las claves y tokens de las variables de entorno se muestran tapados.'))}</small></span>
      </label>
      <div data-region="env-msg" role="status"></div>
      <h4 class="pcx-perms-h">${esc(t('Auditoría reciente'))}</h4>
      ${audit.length ? `<div class="pcx-auditwrap"><table class="pcx-table pcx-audit">
        <thead><tr><th>${esc(t('Cuándo'))}</th><th>${esc(t('Quién'))}</th>
          <th>${esc(t('Qué'))}</th><th>${esc(t('Sobre'))}</th><th>OK</th></tr></thead>
        <tbody>${audit.map((a) => `<tr>
          <td>${esc(fmtDate(a.at))}</td><td>${esc(a.who ?? '—')}</td>
          <td>${esc(a.action ?? '—')}</td>
          <td class="pcx-mono" title="${esc(a.target ?? '')}">${esc(a.target ?? '—')}</td>
          <td class="${a.ok ? 'pcx-ok-text' : 'pcx-bad-text'}">${a.ok ? '✔' : '✗'}</td>
        </tr>`).join('')}</tbody></table></div>`
      : `<p class="pcx-muted">${esc(t('Sin actividad registrada todavía.'))}</p>`}
    </div>`;
    wire(devices);
  }

  function wire(devices) {
    el.querySelector('[data-act="open-explorer"]')
      ?.addEventListener('click', () => openPcExplorer({ getToken }));
    el.querySelector('[data-act="update-agent"]')
      ?.addEventListener('click', (e) => updateAgent(e.currentTarget));
    el.querySelector('[data-act="refresh"]')
      ?.addEventListener('click', () => load());
    el.querySelector('[data-act="grant-all"]')
      ?.addEventListener('click', (e) => grantAll(devices, e.currentTarget));
    el.querySelectorAll('[data-level-btn]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const device = devices[Number(btn.dataset.device)];
        if (!device || device.level === btn.dataset.levelBtn) return;
        const row = btn.closest('[data-device-row]');
        const msg = row?.querySelector('[data-region="device-msg"]');
        const prev = device.level;
        const buttons = [...row.querySelectorAll('[data-level-btn]')];
        buttons.forEach((b) => { b.disabled = true; });
        if (msg) msg.innerHTML = `<span class="pcx-muted">${esc(t('Guardando…'))}</span>`;
        try {
          await apiJson(getToken,
            `/api/pc/permissions/${encodeURIComponent(device.id)}`,
            { method: 'PUT', body: { level: btn.dataset.levelBtn } });
          device.level = btn.dataset.levelBtn;
          buttons.forEach((b) => {
            const on = b.dataset.levelBtn === device.level;
            b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
          });
          if (msg) msg.innerHTML = `<span class="pcx-ok-text">✔ ${esc(t('Guardado'))}: ${esc(levelLabel(device.level))}</span>`;
        } catch (err) {
          // Defensa v0.27.2: si igual llega el error crudo de un agente
          // viejo, mostrar el aviso de actualización, no el texto técnico.
          if (/Nivel inválido/i.test(err?.message || '')) {
            agentInfo = { supported: false, known: false, levels: null,
              agentVersion: agentInfo?.agentVersion || null, outdated: true };
            render();
            const msg2 = el.querySelector(
              `[data-device-row="${btn.dataset.device}"] [data-region="device-msg"]`);
            if (msg2) msg2.innerHTML = `<span class="pcx-bad-text">⚠ ${esc(t('Tu agente no soporta control: actualizalo.'))}</span>`;
            return;
          }
          if (msg) msg.innerHTML = errorHtml(err);
        } finally {
          buttons.forEach((b) => {
            b.disabled = Boolean(data?.publicMode || data?.demo)
              || (Boolean(agentInfo?.outdated) && b.dataset.levelBtn === 'control');
          });
        }
      });
    });
    const envToggle = el.querySelector('[data-region="show-env"]');
    envToggle?.addEventListener('change', async () => {
      const msg = el.querySelector('[data-region="env-msg"]');
      envToggle.disabled = true;
      if (msg) msg.innerHTML = `<span class="pcx-muted">${esc(t('Guardando…'))}</span>`;
      try {
        await apiJson(getToken, '/api/pc/permissions/settings',
          { method: 'PUT', body: { showEnvValues: envToggle.checked } });
        data.showEnvValues = envToggle.checked;
        if (msg) msg.innerHTML = `<span class="pcx-ok-text">✔ ${esc(t('Guardado'))}</span>`;
      } catch (err) {
        envToggle.checked = Boolean(data.showEnvValues);
        if (msg) msg.innerHTML = errorHtml(err);
      } finally {
        envToggle.disabled = Boolean(data?.publicMode);
      }
    });
  }

  // v0.27.2: actualizar el agente viejo desde acá mismo (el endpoint
  // existe desde v0.16.0). Si falla, queda el link a la release.
  async function updateAgent(btn) {
    const msg = el.querySelector('[data-region="update-agent-msg"]');
    if (!globalThis.confirm(t('¿Actualizar Deck KNJ ahora? El agente se reinicia solo.'))) return;
    btn.disabled = true;
    if (msg) msg.innerHTML = `<span class="pcx-muted">${esc(t('Descargando y verificando…'))}</span>`;
    try {
      const r = await apiJson(getToken, '/api/update/apply',
        { method: 'POST', body: {} });
      if (msg) msg.innerHTML = `<span class="pcx-ok-text">${esc(r.message || t('Actualizando… el agente se reinicia solo.'))}</span>`;
      const before = agentInfo?.agentVersion;
      const deadline = Date.now() + 180_000;
      const poll = async () => {
        if (destroyed) return;
        try {
          const h = await apiJson(getToken, '/api/health');
          if (h?.version && h.version !== before) {
            if (msg) msg.innerHTML = `<span class="pcx-ok-text">✔ ${esc(t('Actualizado a {latest}. Recargando…', { latest: h.version }))}</span>`;
            setTimeout(() => globalThis.location?.reload(), 800);
            return;
          }
        } catch { /* agente reiniciando */ }
        if (Date.now() < deadline) setTimeout(poll, 3000);
        else if (msg) msg.innerHTML = `<span class="pcx-muted">${esc(t('La actualización se lanzó; si no vuelve solo, revisá la release.'))}</span>`;
      };
      setTimeout(poll, 3000);
    } catch (err) {
      btn.disabled = false;
      if (msg) msg.innerHTML = errorHtml(err);
    }
  }

  async function grantAll(devices, btn) {
    const targets = devices.filter((d) => d.level !== 'download' && d.level !== 'control' && d.level !== 'admin');
    const flashEl = el.querySelector('[data-region="perms-flash"]');
    if (!targets.length) {
      if (flashEl) flashEl.innerHTML = flash('ok', t('Todos los dispositivos ya tienen lectura + descarga.'));
      return;
    }
    btn.disabled = true;
    btn.textContent = `⏳ ${t('Dando acceso…')}`;
    let done = 0;
    const failures = [];
    for (const device of targets) {
      try {
        await apiJson(getToken,
          `/api/pc/permissions/${encodeURIComponent(device.id)}`,
          { method: 'PUT', body: { level: 'download' } });
        device.level = 'download';
        done += 1;
      } catch (err) {
        failures.push(`${device.name || device.id}: ${err.message}`);
      }
    }
    const msg = failures.length
      ? flash('error', `${t('Se dio lectura + descarga a')} ${done}/${targets.length}. ${t('Fallaron')}: ${failures.join(' · ')}`)
      : flash('ok', `✔ ${t('Lectura + descarga para todos')} (${done} ${t('dispositivos')}).`);
    await load(msg);
  }

  async function load(flashHtml = '') {
    if (!data) el.innerHTML = `<p class="pcx-muted">${esc(t('Cargando permisos de la PC…'))}</p>`;
    try {
      data = await apiJson(getToken, '/api/pc/permissions');
      // Capacidades del proceso que corre (v0.27.2): health de un
      // agente viejo no trae pcLevels y eso ya es la señal.
      let health = null;
      try { health = await apiJson(getToken, '/api/health'); } catch { health = null; }
      agentInfo = agentControlSupport(health, data);
      render(flashHtml);
    } catch (err) {
      if (destroyed) return;
      el.innerHTML = `${errorHtml(err)}
        <button type="button" class="pcx-btn" data-act="retry">↻ ${esc(t('Reintentar'))}</button>`;
      el.querySelector('[data-act="retry"]')?.addEventListener('click', () => load());
    }
  }
  load();
  return {
    refresh: () => load(),
    destroy: () => { destroyed = true; el.innerHTML = ''; },
  };
}
