// Acceso de solo lectura a la PC del agente (v0.24.0).
//
// Jorge: «El agente debe poder leer lo q sea de la PC». Este módulo es
// SOLO la interfaz: explorador pantalla completa + permisos por
// dispositivo en el editor. Todo es lectura: no hay ningún botón de
// borrar, editar, mover ni ejecutar. El servidor (src/agent.js) decide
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
import { t, locale } from './i18n.js?v=0.26.0';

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
  admin: 'Administrador',
};
const levelLabel = (level) => t(LEVEL_LABELS[level] || String(level || 'none'));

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
          <span class="pcx-readonly">${esc(t('solo lectura'))}</span></div>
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

  // ---------- secciones del sistema ----------
  const cellText = (v) => {
    if (v == null) return '—';
    if (typeof v === 'boolean') return v ? t('Sí') : t('No');
    if (Array.isArray(v)) return v.map(cellText).join(', ');
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  };
  function renderSystemTable(items, filter) {
    const rows = items.filter((item) => !filter
      || JSON.stringify(item).toLowerCase().includes(filter));
    if (!items.length) return `<p class="pcx-muted pcx-empty">${esc(t('Sin datos.'))}</p>`;
    if (!rows.length) return `<p class="pcx-muted pcx-empty">${esc(t('Nada coincide con el filtro.'))}</p>`;
    const cols = [...new Set(items.flatMap((item) =>
      (item && typeof item === 'object' ? Object.keys(item) : ['valor'])))];
    return `<div class="pcx-tablewrap"><table class="pcx-table">
      <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((item) => `<tr>${cols.map((c) => {
        const v = item && typeof item === 'object' ? item[c] : item;
        const text = cellText(v);
        return `<td title="${esc(text)}">${esc(text)}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div>`;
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
  function renderSystem(sectionId, data, key, keep = {}) {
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
        ${items ? renderSystemTable(items, (keep.filter || '').trim().toLowerCase()) : ''}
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
      if (body && items) body.innerHTML = renderSystemTable(items, filterEl.value.trim().toLowerCase());
    });
    systemEl.querySelector('[data-act="system-refresh"]')
      ?.addEventListener('click', () => loadSystem(sectionId, { force: true, key }));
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

  const flash = (kind, text) =>
    `<div class="pcx-flash pcx-flash-${kind}" role="status">${esc(text)}</div>`;

  function render(flashHtml = '') {
    if (destroyed || !data) return;
    const devices = Array.isArray(data.devices) ? data.devices : [];
    const audit = Array.isArray(data.audit) ? data.audit : [];
    const locked = Boolean(data.publicMode);
    el.innerHTML = `
    <div class="pcx-perms">
      <p class="pcx-perms-intro">${esc(t('Cada dispositivo pareado tiene su propio nivel para leer esta PC. Todo es solo lectura: nadie puede borrar ni modificar archivos desde Deck KNJ. La descarga es un permiso aparte de la lectura.'))}</p>
      ${locked ? `<div class="pcx-banner pcx-banner-bad">☁️ ${esc(t('Modo servidor/Coolify: este agente no corre en tu PC, así que nunca hay acceso a archivos. Los permisos de abajo solo aplican al agente instalado en la PC.'))}</div>` : ''}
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
          <select class="pcx-level" data-device="${i}" ${locked ? 'disabled' : ''}
            aria-label="${esc(t('Nivel de acceso de'))} ${esc(d.name || d.id)}">
            ${d.level === 'admin' ? `<option value="admin" selected disabled>${esc(t('Administrador'))}</option>` : ''}
            ${['none', 'read', 'download'].map((level) =>
              `<option value="${level}"${d.level === level ? ' selected' : ''}>${esc(levelLabel(level))}</option>`).join('')}
          </select>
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
    el.querySelector('[data-act="refresh"]')
      ?.addEventListener('click', () => load());
    el.querySelector('[data-act="grant-all"]')
      ?.addEventListener('click', (e) => grantAll(devices, e.currentTarget));
    el.querySelectorAll('.pcx-level').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const device = devices[Number(sel.dataset.device)];
        const row = sel.closest('[data-device-row]');
        const msg = row?.querySelector('[data-region="device-msg"]');
        const prev = device.level;
        sel.disabled = true;
        if (msg) msg.innerHTML = `<span class="pcx-muted">${esc(t('Guardando…'))}</span>`;
        try {
          await apiJson(getToken,
            `/api/pc/permissions/${encodeURIComponent(device.id)}`,
            { method: 'PUT', body: { level: sel.value } });
          device.level = sel.value;
          if (msg) msg.innerHTML = `<span class="pcx-ok-text">✔ ${esc(t('Guardado'))}: ${esc(levelLabel(sel.value))}</span>`;
        } catch (err) {
          sel.value = prev;
          if (msg) msg.innerHTML = errorHtml(err);
        } finally {
          sel.disabled = Boolean(data?.publicMode);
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

  async function grantAll(devices, btn) {
    const targets = devices.filter((d) => d.level !== 'download' && d.level !== 'admin');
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
