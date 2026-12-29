import { RENDERERS } from './widgets.js?v=0.27.1';
import { applyGrid, applySpan, parseSpan, GRID_PRESETS, gridFor,
  paginateWidgets, pageReadability, panelGridBox, readableRows, splitPage }
  from './grid.js?v=0.27.1';
import { insertionIndex, moveItem, removeWidget, restoreWidget,
  widgetHasUserData } from './reorder.js?v=0.27.1';
import { iconSvg } from './icons.js?v=0.27.1';
import { APPEARANCE_DEFAULTS, APPEARANCE_OPTIONS, applyAppearance, applyI18n,
  getLang, initUpdateBanner, initVersionBadge, locale, mountLangSelector, t } from './i18n.js?v=0.27.1';
import { createConnectionsUI } from './connections.js?v=0.27.1';

// Editor visual de Deck KNJ: páginas a la izquierda, vista previa tipo
// teléfono en el centro, paleta y ajustes a la derecha.
// Funciona desde localhost sin token, o con token admin (Coolify).
// v0.9.0: i18n es/pt/en, layout por teléfono y apariencia en capas.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let adminToken = localStorage.getItem('deck-admin-token');
let registry = [], templates = [], config = null, stats = null, webhooks = {}, statsHistory = null, aiProviders = [];
let actionCatalog = []; // integradas de PC + allowlist (GET /api/actions/catalog)
let selPage = 0, selWidget = null, dirty = false;
let previewPart = 0; // pantalla interna visible en la previa (v0.23.0)
// Layout en edición: 'shared' o 'device:<id>'. Todo el autoguardado va ahí.
let currentLayout = 'shared';
let layoutDevices = [];

// Traducciones de widgets (frente widgets): si el módulo todavía no está,
// se usa el texto original del registro sin romper el editor.
let localizeWidgetDef = (def) => def;
let localizeCategory = (cat) => cat;
let localizePropLabel = (prop) => prop?.label || '';
let localizeTemplate = (meta) => meta;
import('./i18n-widgets.js?v=0.27.1').then((m) => {
  if (m.localizeWidgetDef) localizeWidgetDef = m.localizeWidgetDef;
  if (m.localizeCategory) localizeCategory = m.localizeCategory;
  if (m.localizePropLabel) localizePropLabel = m.localizePropLabel;
  if (m.localizeTemplate) localizeTemplate = m.localizeTemplate;
  if (config) drawAll();
}).catch(() => { /* sin módulo de widgets: textos originales */ });
const localDef = (def) => (def ? localizeWidgetDef(def, getLang()) || def : def);
const localCat = (cat) => localizeCategory(cat, getLang()) || cat;
const localPropLabel = (prop) => localizePropLabel(prop, getLang()) || prop.label;
const localTemplate = (meta) => localizeTemplate(meta, getLang()) || meta;

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}) },
  });
  return res.json();
}
const uid = () => 'w' + Math.random().toString(36).slice(2, 10);
// v0.22.0: configuración desde el panel (IA/Conexiones/Sistema). Al
// guardar se refresca lo que depende de cada sección, sin recargar.
const connectionsUI = createConnectionsUI({
  getAdminToken: () => adminToken,
  showSection: (id) => showEditorSection(id),
  onSectionSaved: async (section) => {
    if (section === 'ai') {
      const ai = await api('/api/ai/providers').catch(() => null);
      if (ai?.ok) { aiProviders = ai.providers; if (config) drawSettings(); }
    }
    if (['homeAssistant', 'mqtt', 'webhooks'].includes(section)) loadAutomation();
    if (section === 'update') {
      initVersionBadge({ api, badge: $('#app-version'), info: $('#update-info') });
      initUpdateBanner({ api, mount: $('#update-slot') });
    }
    if (section === 'system') loadDiagnostics(false);
  },
});
const page = () => config.pages[selPage];
const widget = () => page()?.widgets.find((w) => w.id === selWidget) || null;

let autosaveTimer = null;
function setDirty(v, msg) {
  dirty = v;
  const el = $('#status');
  el.className = 'save-state' + (v ? ' dirty' : ' saved');
  el.textContent = msg || (v ? `● ${t('Guardando…')}` : t('✓ Guardado · el panel se actualiza solo'));
  if (v && config) {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(saveConfig, 700);
  }
}
async function saveConfig() {
  if (!config) return;
  const r = await api('/api/config', {
    method: 'PUT',
    body: JSON.stringify({
      layout: currentLayout, pages: config.pages, appearance: config.appearance,
    }),
  });
  if (r.ok) {
    if (currentLayout.startsWith('device:')) {
      config.hasOwnLayout = true;
      drawLayoutSelector();
    }
    setDirty(false);
  } else {
    dirty = true;
    const el = $('#status');
    el.className = 'save-state dirty';
    el.textContent = '✗ ' + (r.errors?.join(' · ') || r.error || t('No se pudo guardar'));
  }
}


// Permisos de la PC (v0.24.0): niveles por teléfono + auditoría.
let pcPermissionsMounted = false;
async function loadPcPermissions() {
  const el = $('#pc-permissions-mount');
  if (!el) return;
  const mod = await import('./pc-access.js?v=0.27.1').catch(() => null);
  if (!mod?.mountPcPermissions) {
    el.innerHTML = '<p class="muted small">No se pudo cargar el módulo de permisos.</p>';
    return;
  }
  pcPermissionsMounted = true;
  mod.mountPcPermissions(el, { getToken: () => adminToken });
}

async function load() {
  const w = await api('/api/widgets');
  const cfg = await api(`/api/config?layout=${encodeURIComponent(currentLayout)}`);
  if (!w.ok || !cfg.ok) {
    $('#status').className = 'save-state dirty';
    $('#status').textContent = t('Sin acceso: abrí «Acceso y teléfono» y pegá el token admin.');
    showEditorSection('phone');
    connectionsUI.load();
    return;
  }
  registry = w.widgets; templates = w.templates;
  config = cfg;
  currentLayout = cfg.layout || currentLayout;
  if (Array.isArray(cfg.devices)) layoutDevices = cfg.devices;
  const ai = await api('/api/ai/providers').catch(() => null);
  if (ai?.ok) aiProviders = ai.providers;
  const cat = await api('/api/actions/catalog').catch(() => null);
  if (cat?.ok) actionCatalog = cat.actions;
  connectionsUI.load();
  loadPcPermissions();
  loadObsConfig();
  loadAutomation();
  loadOnboarding();
  loadDiagnostics(false);
  loadActivePage();
  const s = await api('/api/stats');
  if (s.ok) { stats = s.stats; webhooks = s.webhooks || {}; statsHistory = s.history || null; }
  setDirty(false);
  drawAll();
  loadPairing();
}

function drawAll() {
  drawLayoutSelector(); drawPages(); drawPalette();
  drawPreview(); drawSettings(); drawAppearance();
}

// ---- Layout por teléfono ----
function ownLayoutDeviceIds() {
  const own = new Set();
  const layouts = config?.layouts;
  const entries = Array.isArray(layouts) ? layouts
    : layouts && typeof layouts === 'object'
      ? Object.entries(layouts).map(([layout, v]) =>
        (v && typeof v === 'object' ? { layout, ...v } : { layout, hasOwnLayout: Boolean(v) }))
      : [];
  for (const entry of entries) {
    if (typeof entry === 'string') {
      // Backend: layouts = [deviceId, ...] con layout propio.
      own.add(entry.startsWith('device:') ? entry.slice(7) : entry);
      continue;
    }
    const id = entry.deviceId || entry.id
      || (String(entry.layout || '').startsWith('device:')
        ? String(entry.layout).slice(7) : null);
    if (id && entry.hasOwnLayout !== false && entry.own !== false) own.add(id);
  }
  for (const dev of layoutDevices) if (dev.hasOwnLayout) own.add(dev.id);
  if (currentLayout.startsWith('device:') && config?.hasOwnLayout) {
    own.add(currentLayout.slice(7));
  }
  return own;
}
const layoutDeviceName = (id) =>
  layoutDevices.find((d) => d.id === id)?.name || id;

function drawLayoutSelector() {
  const select = $('#layout-select');
  if (!select || !config) return;
  const own = ownLayoutDeviceIds();
  select.innerHTML = `<option value="shared">${esc(t('Compartido (todos los teléfonos)'))}</option>`
    + layoutDevices.map((dev) => `<option value="device:${esc(dev.id)}">${
      esc(own.has(dev.id)
        ? t('{name} (layout propio)', { name: dev.name })
        : t('{name} (usa el compartido)', { name: dev.name }))}</option>`).join('');
  select.value = currentLayout;
  if (select.value !== currentLayout) select.value = 'shared';
  const note = $('#layout-note');
  const useShared = $('#layout-use-shared');
  if (currentLayout === 'shared') {
    note.textContent = t('Editando el layout compartido: se aplica a los teléfonos sin layout propio.');
    useShared.hidden = true;
  } else {
    const id = currentLayout.slice(7);
    const hasOwn = own.has(id);
    note.textContent = t('Editando el layout de {name}: solo afecta a ese teléfono.',
      { name: layoutDeviceName(id) })
      + (hasOwn ? '' : ` ${t('Este teléfono todavía usa el layout compartido; al guardar, se crea su layout propio.')}`);
    useShared.hidden = !hasOwn;
  }
}

async function switchLayout(next) {
  if (!config || next === currentLayout) { drawLayoutSelector(); return; }
  if (dirty) {
    clearTimeout(autosaveTimer);
    await saveConfig();
    if (dirty) { drawLayoutSelector(); return; } // no perder cambios
  }
  const cfg = await api(`/api/config?layout=${encodeURIComponent(next)}`);
  if (!cfg.ok) {
    $('#status').className = 'save-state dirty';
    $('#status').textContent = `✗ ${cfg.error || t('No se pudo cargar el layout.')}`;
    drawLayoutSelector();
    return;
  }
  config = cfg;
  currentLayout = cfg.layout || next;
  if (Array.isArray(cfg.devices)) layoutDevices = cfg.devices;
  selPage = 0; selWidget = null;
  setDirty(false);
  drawAll();
}
$('#layout-select').onchange = (e) => switchLayout(e.target.value);
$('#layout-use-shared').onclick = async () => {
  if (!currentLayout.startsWith('device:')) return;
  const id = currentLayout.slice(7);
  if (!confirm(t('¿Borrar el layout propio de {name} y volver al compartido?',
    { name: layoutDeviceName(id) }))) return;
  const r = await api(`/api/config/layout?layout=${encodeURIComponent(currentLayout)}`,
    { method: 'DELETE' });
  if (!r.ok) {
    $('#status').className = 'save-state dirty';
    $('#status').textContent = `✗ ${r.error || t('No se pudo borrar el layout propio.')}`;
    return;
  }
  currentLayout = 'shared';
  const cfg = await api('/api/config?layout=shared');
  if (cfg.ok) {
    config = cfg;
    if (Array.isArray(cfg.devices)) layoutDevices = cfg.devices;
  }
  selPage = 0; selWidget = null;
  drawAll();
  setDirty(false, `✓ ${t('Layout propio borrado. Ahora editás el compartido.')}`);
};

function drawPages() {
  $('#pages-list').innerHTML = config.pages.map((p, i) =>
    `<div class="page-item ${i === selPage ? 'on' : ''}" data-page="${i}" role="button" tabindex="0">
       <span class="drag-handle" data-drag-page="${i}" title="${esc(t('Arrastrar para ordenar'))}" aria-label="${esc(t('Arrastrar página'))}">⠿</span>
       <span class="page-item-name">${esc(p.name)}</span><span class="count">${esc(t('{n} widgets', { n: p.widgets.length }))}</span></div>`).join('');
  $('#pages-list').querySelectorAll('[data-page]').forEach((b) => {
    b.onclick = (e) => {
      if (e.target.closest('[data-drag-page]')) return;
      selPage = Number(b.dataset.page); selWidget = null; previewPart = 0; drawAll();
    };
    b.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); }
    };
  });
  $('#pages-list').querySelectorAll('[data-drag-page]').forEach((h) =>
    attachDrag(h, () => [...$('#pages-list').querySelectorAll('[data-page]')], (from, to) => {
      config.pages = moveItem(config.pages, from, to);
      selPage = to; selWidget = null;
      setDirty(true); drawAll();
    }));
  drawPageWarning();
  const tplQuery = ($('#template-search')?.value || '').trim().toLowerCase();
  const tplShown = templates.filter((tpl) => {
    if (!tplQuery) return true;
    const local = localTemplate(tpl);
    const hay = `${tpl.id} ${tpl.name} ${tpl.description || ''} ${local.name} ${local.description || ''} rendimiento performance cpu gpu procesador grafica memoria red`.toLowerCase();
    return tplQuery.split(/\s+/).every((w) => hay.includes(w));
  });
  $('#templates').innerHTML = tplShown.length ? tplShown.map((tpl) => {
    const local = localTemplate(tpl);
    const featured = tpl.id === 'rendimiento' ? ' template-featured' : '';
    return `<button class="template-btn${featured}" data-template="${tpl.id}"><b>+ ${esc(local.name)}</b><span>${esc(local.description || '')}</span></button>`;
  }).join('') : `<p class="muted">${esc(t('Sin plantillas para esa búsqueda.'))}</p>`;
  $('#templates').querySelectorAll('[data-template]').forEach((b) => b.onclick = async () => {
    const r = await api(`/api/templates/${b.dataset.template}`);
    if (!r.ok) return;
    const existing = config.pages.findIndex((pg) => pg.name === r.page.name);
    if (existing >= 0) {
      // Nunca pisar sin aviso: reemplazar o agregar como copia.
      if (confirm(t('Ya existe una página «{name}».\nAceptar: reemplazarla por la plantilla.\nCancelar: agregarla como copia.',
        { name: r.page.name }))) {
        config.pages[existing] = r.page;
        selPage = existing;
      } else {
        r.page.name = t('{name} (copia)', { name: r.page.name });
        config.pages.push(r.page);
        selPage = config.pages.length - 1;
      }
    } else {
      config.pages.push(r.page);
      selPage = config.pages.length - 1;
    }
    selWidget = null; setDirty(true); drawAll();
  });
  $('#actions-list').innerHTML = config.actions.length
    ? config.actions.map((a) => `<li><code>${esc(a.id)}</code> — ${esc(a.label)}</li>`).join('')
    : `<li class="muted">${esc(t('Sin acciones todavía.'))}</li>`;
}

// v0.23.0: aviso de legibilidad. Si la página no entra legible en
// un teléfono típico, en el panel se parte en pantallas internas;
// acá se avisa y se ofrece dividirla en páginas reales con un botón.
function previewParts() {
  const orient = $('#phone-frame')?.dataset.orientation === 'landscape'
    ? 'landscape' : 'portrait';
  const logical = orient === 'landscape'
    ? { width: 844, height: 390 } : { width: 390, height: 844 };
  const box = panelGridBox(logical);
  const { cols } = gridFor(page(), orient);
  return paginateWidgets(page().widgets || [], cols, readableRows(box.height));
}
function drawPageWarning() {
  const box = $('#page-warning');
  if (!box || !config) return;
  const info = pageReadability(page(), 'portrait');
  const parts = previewParts();
  if (!info.overloaded && parts.length < 2) { box.innerHTML = ''; return; }
  const n = Math.max(info.parts, parts.length);
  box.innerHTML = `<div class="page-warning" role="alert">
    <strong>${esc(t('Esta página está sobrecargada para leerse bien.'))}</strong><br>
    ${esc(t('En el teléfono se muestra en {n} pantallas para no achicar la letra. Podés dividirla en páginas reales:', { n }))}
    <button type="button" id="split-page-btn">${esc(t('Dividir en {n} páginas', { n: info.parts }))}</button>
    ${parts.length > 1 ? `<div class="subpage-nav">
      <button type="button" id="subpage-prev">← ${esc(t('Parte anterior'))}</button>
      <button type="button" id="subpage-next">${esc(t('Parte siguiente'))} →</button>
    </div>` : ''}
  </div>`;
  const splitBtn = box.querySelector('#split-page-btn');
  if (splitBtn) splitBtn.onclick = () => {
    const divided = splitPage(page());
    if (!divided) return;
    config.pages.splice(selPage, 1, ...divided);
    previewPart = 0; selWidget = null;
    setDirty(true); drawAll();
  };
  const prev = box.querySelector('#subpage-prev');
  const next = box.querySelector('#subpage-next');
  if (prev) prev.onclick = () => {
    previewPart = Math.max(0, previewPart - 1); drawPreview(); drawPageWarning();
  };
  if (next) next.onclick = () => {
    previewPart = Math.min(parts.length - 1, previewPart + 1);
    drawPreview(); drawPageWarning();
  };
}

let paletteQuery = '';
const paletteOpen = new Set(['Este dispositivo']);
function drawPalette() {
  const box = $('#palette');
  const q = paletteQuery.trim().toLowerCase();
  const matches = (w) => {
    if (!q) return true;
    const local = localDef(w);
    return `${w.name} ${w.description} ${w.category} ${local.name} ${local.description || ''} ${localCat(w.category)}`
      .toLowerCase().includes(q);
  };
  const categories = [...new Set(registry.map((w) => w.category))];
  const groupsHtml = categories.map((cat) => {
    const items = registry.filter((w) => w.category === cat && matches(w));
    if (!items.length) return '';
    const open = q || paletteOpen.has(cat);
    return `<details class="palette-cat" data-cat="${esc(cat)}" ${open ? 'open' : ''}>
      <summary>${esc(localCat(cat))}<span class="count">${items.length}</span></summary>
      <div class="palette-grid">${items.map((w) => {
        const local = localDef(w);
        return `<button class="palette-btn" data-add="${w.id}"><b><span class="w-icon">${iconSvg(w.icon || '')}</span>${esc(local.name)}</b><span>${esc(local.description || '')}</span></button>`;
      }).join('')}
      </div></details>`;
  }).join('');
  box.innerHTML = `<input class="palette-search" id="palette-search" type="search"
      placeholder="${esc(t('Buscar entre {n} widgets…', { n: registry.length }))}" value="${esc(paletteQuery)}" aria-label="${esc(t('Buscar widgets'))}">`
    + (groupsHtml || `<p class="palette-empty">${esc(t('Ningún widget coincide con la búsqueda.'))}</p>`);
  const search = box.querySelector('#palette-search');
  search.oninput = () => {
    paletteQuery = search.value;
    const pos = search.selectionStart;
    drawPalette();
    const next = $('#palette-search');
    next.focus(); next.setSelectionRange(pos, pos);
  };
  box.querySelectorAll('.palette-cat').forEach((d) => d.addEventListener('toggle', () => {
    if (d.open) paletteOpen.add(d.dataset.cat); else paletteOpen.delete(d.dataset.cat);
  }));
  box.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => {
    const def = registry.find((w) => w.id === b.dataset.add);
    const props = {};
    for (const prop of def?.props || []) if (prop.default != null) props[prop.key] = prop.default;
    const w = { id: uid(), type: b.dataset.add, span: def?.defaultSpan || '1x1', props };
    page().widgets.push(w);
    selWidget = w.id;
    setDirty(true); drawAll();
  });
}

let previewCleanups = [];
function drawPreview() {
  // Sin fugas: parar timers/listeners/observadores de la previa anterior
  // antes de montar la nueva (antes cada redibujo acumulaba ticks).
  for (const cleanup of previewCleanups) { try { cleanup(); } catch { /* ok */ } }
  previewCleanups = [];
  const p = page();
  $('#page-name-input').value = p.name;
  $('#preview-page-name').textContent = p.name;
  $('#preview-dots').innerHTML = config.pages.map((_, i) =>
    `<i class="${i === selPage ? 'on' : ''}"></i>`).join('');
  // Apariencia global en la raíz de la vista previa (como :root en el panel).
  applyAppearance($('#phone-screen'), config.appearance);
  const grid = document.createElement('div');
  grid.className = 'grid';
  const orient = $('#phone-frame').dataset.orientation === 'landscape'
    ? 'landscape' : 'portrait';
  const parts = previewParts();
  if (selWidget) {
    const idx = parts.findIndex((part) => part.some((w) => w.id === selWidget));
    if (idx >= 0) previewPart = idx;
  }
  previewPart = Math.max(0, Math.min(parts.length - 1, previewPart));
  const partWidgets = parts[previewPart] || [];
  if (parts.length > 1) {
    $('#preview-page-name').textContent =
      `${p.name} · ${previewPart + 1}/${parts.length}`;
  }
  const partPage = { ...p, widgets: partWidgets };
  const cols = applyGrid(grid, partPage, orient);
  applyAppearance(grid, p.appearance);
  for (const w of partWidgets) {
    const el = document.createElement('div');
    el.className = `widget span-${w.span || '1x1'}${w.id === selWidget ? ' selected' : ''}`;
    el.dataset.span = w.span || '1x1';
    applySpan(el, w.span || '1x1', cols);
    el.title = t('Tocá para editar');
    applyAppearance(el, w.appearance);
    grid.appendChild(el);
    const previewRenderer = RENDERERS[w.type]
      || (w.type.startsWith('addon:') ? RENDERERS['addon-widget'] : null);
    const mountedPreview = previewRenderer?.mount(el, {
      id: 'preview-' + w.id, type: w.type,
      deviceId: currentLayout.startsWith('device:') ? currentLayout.slice(7) : 'editor-preview',
      props: w.props || {}, stats, webhooks, history: statsHistory,
      mode: config.mode,
      // Preview: lecturas reales (proxy/QR), acciones bloqueadas.
      api: async (path, opts) => (path.startsWith('/api/proxy') || path.startsWith('/api/qr')
        || ((path.startsWith('/api/ai/') || path.startsWith('/api/automation/')
          || path.startsWith('/api/ha/') || path.startsWith('/api/mqtt/')
          || path.startsWith('/api/obs/') || path.startsWith('/api/audio/')
          || path.startsWith('/api/knj/') || path === '/api/ai/local-sessions')
          && (!opts || !opts.method || opts.method === 'GET'))
        ? api(path, opts)
        : { ok: false, error: t('Vista previa: no ejecuta') }),
      toast: () => {},
    });
    if (mountedPreview?.stop) previewCleanups.push(() => mountedPreview.stop());
    el.dataset.widgetId = w.id;
    el.dataset.widgetType = w.type;
    // Controles del editor sobre el módulo. Los widgets asíncronos
    // reescriben su innerHTML al cargar: el observador repone los
    // controles para que eliminar/arrastrar nunca desaparezcan.
    const controls = document.createElement('span');
    controls.className = 'widget-controls';
    if (w.id === selWidget) {
      const del = document.createElement('button');
      del.className = 'widget-delete';
      del.type = 'button';
      del.title = t('Eliminar módulo (Supr)');
      del.setAttribute('aria-label', t('Eliminar módulo'));
      del.innerHTML = iconSvg('trash');
      del.onclick = (e) => { e.stopPropagation(); deleteSelectedWidget(); };
      controls.appendChild(del);
    }
    const handle = document.createElement('span');
    handle.className = 'drag-handle widget-drag';
    handle.textContent = '⠿';
    handle.title = t('Arrastrar para ordenar');
    handle.setAttribute('aria-label', t('Arrastrar widget'));
    controls.appendChild(handle);
    el.appendChild(controls);
    const observer = new MutationObserver(() => {
      if (!el.contains(controls)) el.appendChild(controls);
    });
    observer.observe(el, { childList: true });
    const observerTimer = setTimeout(() => observer.disconnect(), 15000);
    previewCleanups.push(() => { clearTimeout(observerTimer); observer.disconnect(); });
    el.onclick = (e) => {
      if (e.target.closest('.widget-drag,.widget-delete')) return;
      selWidget = w.id; drawPreview(); drawSettings();
    };
    attachDrag(handle, () => [...grid.querySelectorAll('.widget[data-widget-id]')], (from, to) => {
      const partIds = partWidgets.map((x) => x.id);
      const globalFrom = page().widgets.findIndex((x) => x.id === partIds[from]);
      const targetId = partIds[Math.min(to, partIds.length - 1)];
      const globalTo = page().widgets.findIndex((x) => x.id === targetId);
      page().widgets = moveItem(page().widgets, globalFrom, globalTo);
      selWidget = w.id;
      setDirty(true); drawPreview(); drawSettings();
    });
  }
  if (!partWidgets.length) {
    grid.innerHTML = `<div class="widget span-2x2 empty-state" style="grid-column:1/-1;grid-row:1/-1">
      <span class="w-icon big-icon">${iconSvg('layers')}</span>
      <div class="empty-title">${esc(t('Página vacía'))}</div>
      <div class="sub">${esc(t('Agregá módulos desde la paleta de la derecha y ordenalos arrastrando.'))}</div></div>`;
  }
  $('#preview').replaceChildren(grid);
  // v0.18.0: vista previa fiel al panel: la grilla se ajusta a la caja
  // real de la pantalla simulada (sin scroll, todo visible), igual que
  // en el teléfono. El transform de escala no afecta clientWidth/Height.
  applyGrid(grid, partWidgets.length ? partPage
    : { ...p, widgets: [{ span: `${cols}x2` }] }, orient);
}

// ---- Apariencia: global, página actual y widget seleccionado ----
const APPEARANCE_FIELDS = [
  ['accent', 'Color de acento',
    { blue: 'Azul', violet: 'Violeta', green: 'Verde', amber: 'Ámbar', rose: 'Rosa', cyan: 'Cian' }],
  ['radius', 'Radio', { sharp: 'Recto', soft: 'Suave', round: 'Redondeado' }],
  ['density', 'Densidad', { compact: 'Compacta', normal: 'Normal', roomy: 'Amplia' }],
  ['fontScale', 'Tamaño de fuente', { small: 'Pequeña', normal: 'Normal', large: 'Grande' }],
  ['surface', 'Superficie',
    { solid: 'Sólida', glass: 'Vidrio', outline: 'Contorno', gradient: 'Degradado' }],
];
function appearanceFieldsHtml(scope, appearance, { inherit = false } = {}) {
  return APPEARANCE_FIELDS.map(([field, label, values]) => {
    const current = appearance?.[field]
      || (inherit ? '' : APPEARANCE_DEFAULTS[field]);
    return `<label class="field">${esc(t(label))}
      <select data-appearance-scope="${scope}" data-appearance-field="${field}">
        ${inherit ? `<option value="" ${current === '' ? 'selected' : ''}>${esc(t('Heredar'))}</option>` : ''}
        ${APPEARANCE_OPTIONS[field].map((value) =>
          `<option value="${value}" ${current === value ? 'selected' : ''}>${esc(t(values[value]))}</option>`).join('')}
      </select></label>`;
  }).join('');
}
function bindAppearanceFields(root) {
  root.querySelectorAll('[data-appearance-field]').forEach((select) => {
    select.onchange = () => {
      const { appearanceScope: scope, appearanceField: field } = select.dataset;
      const value = select.value;
      if (scope === 'global') {
        config.appearance = { ...APPEARANCE_DEFAULTS, ...config.appearance };
        config.appearance[field] = value;
        applyAppearance($('#phone-screen'), config.appearance);
      } else if (scope === 'page') {
        const p = page();
        p.appearance = { ...(p.appearance || {}) };
        if (value) p.appearance[field] = value; else delete p.appearance[field];
        if (!Object.keys(p.appearance).length) delete p.appearance;
        applyAppearance($('#preview .grid'), p.appearance);
      } else if (scope === 'widget') {
        const w = widget();
        if (!w) return;
        w.appearance = { ...(w.appearance || {}) };
        if (value) w.appearance[field] = value; else delete w.appearance[field];
        if (!Object.keys(w.appearance).length) delete w.appearance;
        applyAppearance(
          document.querySelector(`#preview .widget[data-widget-id="${w.id}"]`),
          w.appearance);
      }
      setDirty(true);
    };
  });
}
function gridSettingsHtml() {
  const p = page();
  const current = !p?.grid ? 'clasica'
    : (GRID_PRESETS.find((g) => g.grid
      && JSON.stringify(g.grid) === JSON.stringify(p.grid))?.id || 'custom');
  const orient = $('#phone-frame').dataset.orientation === 'landscape'
    ? 'landscape' : 'portrait';
  const g = p?.grid?.[orient] || { cols: orient === 'landscape' ? 4 : 2, rows: 0 };
  return `<h3>${esc(t('Grilla de la página'))}</h3>
    <label class="field">${esc(t('Preset'))}
      <select id="grid-preset">
        ${GRID_PRESETS.map((preset) => `<option value="${preset.id}" ${current === preset.id ? 'selected' : ''}>${esc(preset.label)}</option>`).join('')}
        ${current === 'custom' ? `<option value="custom" selected>${esc(t('Personalizada'))}</option>` : ''}
      </select></label>
    <div class="inline-fields">
      <label class="field">${esc(t('Columnas'))} (${orient === 'landscape' ? '↔' : '↕'})
        <input id="grid-cols" type="number" min="1" max="12" value="${g.cols}"></label>
      <label class="field">${esc(t('Filas (0 = libres)'))}
        <input id="grid-rows" type="number" min="0" max="8" value="${g.rows}"></label>
    </div>
    <p class="muted small">${esc(t('La grilla se guarda por orientación: cambiá Vertical/Horizontal para ajustar la otra. Los tamaños de widget son libres (ej. 4x2).'))}</p>`;
}
function bindGridSettings(box) {
  const preset = box.querySelector('#grid-preset');
  if (!preset) return;
  preset.onchange = () => {
    const found = GRID_PRESETS.find((g) => g.id === preset.value);
    if (!found) return;
    if (found.grid) page().grid = JSON.parse(JSON.stringify(found.grid));
    else delete page().grid;
    setDirty(true); drawPreview(); drawAppearance();
  };
  const applyCustom = () => {
    const orient = $('#phone-frame').dataset.orientation === 'landscape'
      ? 'landscape' : 'portrait';
    const cols = Math.max(1, Math.min(12,
      Math.round(Number(box.querySelector('#grid-cols').value) || 2)));
    const rows = Math.max(0, Math.min(8,
      Math.round(Number(box.querySelector('#grid-rows').value) || 0)));
    page().grid = { ...(page().grid || {}), [orient]: { cols, rows } };
    setDirty(true); drawPreview();
  };
  box.querySelector('#grid-cols').onchange = applyCustom;
  box.querySelector('#grid-rows').onchange = applyCustom;
}
function drawAppearance() {
  const box = $('#appearance-settings');
  if (!box || !config) return;
  box.innerHTML = `<h3>${esc(currentLayout === 'shared' ? t('Global') : t('De este teléfono'))}</h3>`
    + appearanceFieldsHtml('global', config.appearance)
    + `<h3>${esc(t('Página actual'))}</h3>`
    + appearanceFieldsHtml('page', page()?.appearance, { inherit: true })
    + gridSettingsHtml();
  bindAppearanceFields(box);
  bindGridSettings(box);
}

// ---- Smart Stack: hijos en props.items, sin stacks anidados ----
function stackSettingsHtml(w) {
  const items = Array.isArray(w.props?.items) ? w.props.items : [];
  const interval = w.props?.interval ?? w.props?.intervalSec ?? 10;
  const simpleTypes = registry.filter((def) => def.id !== 'smart-stack');
  const rows = items.map((item, i) => {
    const def = registry.find((r) => r.id === item.type);
    const name = def ? localDef(def).name : item.type;
    return `<div class="stack-item">
      <span class="stack-item-name">${esc(name)}</span>
      <select data-stack-span="${i}" aria-label="${esc(t('Tamaño'))}">
        ${['1x1', '2x1', '1x2', '2x2'].map((s) =>
          `<option value="${s}" ${(item.span || '1x1') === s ? 'selected' : ''}>${s}</option>`).join('')}
      </select>
      <button type="button" data-stack-up="${i}" ${i === 0 ? 'disabled' : ''} title="${esc(t('Subir'))}" aria-label="${esc(t('Subir'))}">↑</button>
      <button type="button" data-stack-down="${i}" ${i === items.length - 1 ? 'disabled' : ''} title="${esc(t('Bajar'))}" aria-label="${esc(t('Bajar'))}">↓</button>
      <button type="button" data-stack-remove="${i}" class="danger-ghost" title="${esc(t('Quitar'))}" aria-label="${esc(t('Quitar'))}">✕</button>
    </div>`;
  }).join('');
  return `<div class="stack-settings">
    <label class="field">${esc(t('Intervalo (segundos)'))}
      <input data-stack-interval inputmode="numeric" type="number" min="3" max="300"
        value="${esc(interval)}"></label>
    <h3>${esc(t('Widgets de la pila'))}</h3>
    <p class="muted small">${esc(t('La pila rota entre estos widgets en el panel.'))}</p>
    ${rows || `<p class="muted small">${esc(t('Sin widgets todavía: agregá el primero.'))}</p>`}
    <div class="stack-add">
      <select data-stack-add-type aria-label="${esc(t('Agregar widget'))}">
        <option value="">${esc(t('— elegir widget —'))}</option>
        ${simpleTypes.map((def) =>
          `<option value="${esc(def.id)}">${esc(localDef(def).name)}</option>`).join('')}
      </select>
      <button type="button" data-stack-add>${esc(t('Agregar'))}</button>
    </div>
  </div>`;
}
function bindStackSettings(box, w) {
  w.props = w.props || {};
  if (!Array.isArray(w.props.items)) w.props.items = [];
  const refresh = () => { setDirty(true); drawPreview(); drawSettings(); };
  const intervalInput = box.querySelector('[data-stack-interval]');
  if (intervalInput) intervalInput.oninput = () => {
    const seconds = Math.max(3, Math.min(300, Number(intervalInput.value) || 10));
    w.props.intervalSec = seconds;
    delete w.props.interval;
    setDirty(true); drawPreview();
  };
  box.querySelectorAll('[data-stack-span]').forEach((select) => {
    select.onchange = () => {
      w.props.items[Number(select.dataset.stackSpan)].span = select.value;
      refresh();
    };
  });
  box.querySelectorAll('[data-stack-up]').forEach((b) => b.onclick = () => {
    const i = Number(b.dataset.stackUp);
    [w.props.items[i - 1], w.props.items[i]] = [w.props.items[i], w.props.items[i - 1]];
    refresh();
  });
  box.querySelectorAll('[data-stack-down]').forEach((b) => b.onclick = () => {
    const i = Number(b.dataset.stackDown);
    [w.props.items[i + 1], w.props.items[i]] = [w.props.items[i], w.props.items[i + 1]];
    refresh();
  });
  box.querySelectorAll('[data-stack-remove]').forEach((b) => b.onclick = () => {
    w.props.items.splice(Number(b.dataset.stackRemove), 1);
    refresh();
  });
  const addBtn = box.querySelector('[data-stack-add]');
  if (addBtn) addBtn.onclick = () => {
    const type = box.querySelector('[data-stack-add-type]').value;
    if (!type || type === 'smart-stack') return;
    const def = registry.find((r) => r.id === type);
    const props = {};
    for (const prop of def?.props || []) if (prop.default != null) props[prop.key] = prop.default;
    w.props.items.push({ id: uid(), type, span: def?.defaultSpan || '1x1', props });
    refresh();
  };
}

// Aviso si el widget quedó más chico que su tamaño mínimo legible.
function spanWarningHtml(w, rawDef) {
  const min = rawDef.minSpan || rawDef.defaultSpan || '1x1';
  const cur = parseSpan(w.span || '1x1');
  const need = parseSpan(min);
  if (cur.cols >= need.cols && cur.rows >= need.rows) return '';
  return `<div class="span-warning" role="alert">
    ${esc(t('Este widget se lee mejor en {min} o más grande; ahora está en {cur} y el contenido puede cortarse.',
      { min, cur: w.span || '1x1' }))}
    <br><button type="button" id="apply-min-span">${esc(t('Usar tamaño recomendado {min}', { min }))}</button>
  </div>`;
}

function drawSettings() {
  const box = $('#widget-settings');
  const w = widget();
  const col = $('#widget-settings-col'); if (col) col.hidden = !w;
  if (!w) { box.innerHTML = `<p class="muted small">${esc(t('Ninguno. Tocá uno en la vista previa.'))}</p>`; return; }
  const rawDef = registry.find((r) => r.id === w.type) || { name: w.type, props: [] };
  const def = localDef(rawDef);
  const wi = page().widgets.indexOf(w);
  const isStack = w.type === 'smart-stack';
  const propFields = (rawDef.props || [])
    .filter((p) => !isStack || !['interval', 'intervalSec', 'items'].includes(p.key))
    .map((p) => {
    const label = localPropLabel(p);
    if (p.type === 'action' || p.type === 'actions') {
      const builtin = actionCatalog.filter((a) => a.source === 'builtin');
      const custom = actionCatalog.filter((a) => a.source !== 'builtin');
      const opt = (a, sel) => `<option value="${esc(a.id)}" ${sel ? 'selected' : ''} ${a.disponible ? '' : 'disabled'}>${esc(a.icon || '▶')} ${esc(a.name)}${a.requiresConfirmacion ? ` (${esc(t('pide confirmación'))})` : ''}${a.disponible ? '' : ` (${esc(t('solo agente local'))})`}</option>`;
      if (p.type === 'actions') {
        const chosen = String(w.props?.[p.key] || '').split(',').map((x) => x.trim()).filter(Boolean);
        const check = (a) => `<label class="check-line"><input type="checkbox" data-action-multi="${esc(a.id)}" ${chosen.includes(a.id) ? 'checked' : ''} ${a.disponible ? '' : 'disabled'}> ${esc(a.icon || '▶')} ${esc(a.name)}${a.requiresConfirmacion ? ` (${esc(t('pide confirmación'))})` : ''}</label>`;
        return `<div class="field">${esc(label)}
          <div class="muted small">${esc(t('Control de PC (solo agente local)'))}</div>
          ${builtin.map(check).join('')}
          ${custom.length ? `<div class="muted small">${esc(t('Personalizadas'))}</div>${custom.map(check).join('')}` : ''}
          </div>`;
      }
      return `<label class="field">${esc(label)}
        <select data-prop="${p.key}"><option value="">${esc(t('— elegir —'))}</option>
        <optgroup label="${esc(t('Control de PC (solo agente local)'))}">${builtin.map((a) => opt(a, w.props?.[p.key] === a.id)).join('')}</optgroup>
        ${custom.length ? `<optgroup label="${esc(t('Personalizadas'))}">${custom.map((a) => opt(a, w.props?.[p.key] === a.id)).join('')}</optgroup>` : ''}
        </select></label>`;
    }
    if (p.type === 'ha-entity') {
      const current = w.props?.[p.key] || '';
      const opts = haEntities.length ? haEntities : (current
        ? [{ entityId: current, name: current, state: '' }] : []);
      return `<label class="field">${esc(label)}
        <select data-prop="${p.key}"><option value="">${esc(t('— elegir (descubrí entidades en Automatización y casa) —'))}</option>
        ${opts.map((e) => `<option value="${esc(e.entityId)}" ${current === e.entityId ? 'selected' : ''}>${esc(e.name)} (${esc(e.entityId)})</option>`).join('')}
        </select></label>`;
    }
    if (p.type === 'automation-rule') {
      const current = w.props?.[p.key] || '';
      return `<label class="field">${esc(label)}
        <select data-prop="${p.key}"><option value="">${esc(t('— elegir regla —'))}</option>
        ${automationRules.map((r) => `<option value="${esc(r.id)}" ${current === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
        </select></label>`;
    }
    if (p.type === 'ai-provider') {
      const current = w.props?.[p.key] ?? p.default ?? 'principal';
      const opts = aiProviders.length ? aiProviders
        : [{ id: 'principal', name: t('Principal'), configured: false }];
      return `<label class="field">${esc(label)}
        <select data-prop="${p.key}">
        ${opts.map((a) => `<option value="${esc(a.id)}" ${current === a.id ? 'selected' : ''}>${esc(a.configured ? a.name : t('{name} (sin clave)', { name: a.name }))}</option>`).join('')}
        </select></label>`;
    }
    if (p.type === 'textarea') {
      return `<label class="field">${esc(label)}
        <textarea data-prop="${p.key}" rows="2">${esc(w.props?.[p.key] ?? p.default ?? '')}</textarea></label>`;
    }
    return `<label class="field">${esc(label)}
      <input data-prop="${p.key}" ${p.type === 'number' ? 'inputmode="decimal"' : ''}
        value="${esc(w.props?.[p.key] ?? p.default ?? '')}" placeholder="${p.type === 'url' ? 'https://…' : ''}"></label>`;
  }).join('');
  box.innerHTML = `
    <p style="margin:0 0 .7rem"><strong>${esc(def.name)}</strong>
      <span class="muted small">· ${esc(t('posición {i} de {n}', { i: wi + 1, n: page().widgets.length }))}</span></p>
    <div class="field">${esc(t('Tamaño'))}
      <div class="span-picker">${['1x1', '2x1', '1x2', '2x2'].map((s) =>
        `<button data-span="${s}" class="${(w.span || '1x1') === s ? 'on' : ''}">${s}</button>`).join('')}
      </div>
      <div class="inline-fields">
        <label class="field">${esc(t('Ancho'))}
          <input id="span-cols" type="number" min="1" max="12" value="${parseSpan(w.span).cols}"></label>
        <label class="field">${esc(t('Alto'))}
          <input id="span-rows" type="number" min="1" max="8" value="${parseSpan(w.span).rows}"></label>
      </div></div>
    ${spanWarningHtml(w, rawDef)}
    ${propFields}
    ${isStack ? stackSettingsHtml(w) : ''}
    <h3>${esc(t('Apariencia del widget'))}</h3>
    ${appearanceFieldsHtml('widget', w.appearance, { inherit: true })}
    <div class="settings-actions">
      <button data-up ${wi === 0 ? 'disabled' : ''}>${esc(t('↑ Antes'))}</button>
      <button data-down ${wi === page().widgets.length - 1 ? 'disabled' : ''}>${esc(t('↓ Después'))}</button>
      <button data-del class="danger-ghost">${esc(t('Eliminar módulo'))}</button>
    </div>`;
  const minBtn = box.querySelector('#apply-min-span');
  if (minBtn) minBtn.onclick = () => {
    w.span = rawDef.minSpan || rawDef.defaultSpan || '1x1';
    setDirty(true); drawPreview(); drawSettings(); drawPages();
  };
  box.querySelectorAll('[data-span]').forEach((b) => b.onclick = () => {
    w.span = b.dataset.span; setDirty(true); drawPreview(); drawSettings(); drawPages();
  });
  const applySpanInputs = () => {
    const cols = Math.max(1, Math.min(12,
      Math.round(Number(box.querySelector('#span-cols').value) || 1)));
    const rows = Math.max(1, Math.min(8,
      Math.round(Number(box.querySelector('#span-rows').value) || 1)));
    w.span = `${cols}x${rows}`;
    setDirty(true); drawPreview(); drawSettings();
  };
  box.querySelector('#span-cols').onchange = applySpanInputs;
  box.querySelector('#span-rows').onchange = applySpanInputs;
  box.querySelectorAll('[data-prop]').forEach((input) => input.oninput = () => {
    w.props = w.props || {};
    w.props[input.dataset.prop] = input.value;
    // Al elegir acción, la etiqueta se completa sola si estaba vacía.
    if (input.dataset.prop === 'actionId' && !w.props.label) {
      const found = actionCatalog.find((a) => a.id === input.value);
      if (found) w.props.label = found.name;
    }
    setDirty(true); drawPreview();
    if (input.dataset.prop === 'actionId') drawSettings();
  });
  box.querySelectorAll('[data-action-multi]').forEach((input) => input.onchange = () => {
    w.props = w.props || {};
    const chosen = [...box.querySelectorAll('[data-action-multi]:checked')]
      .map((c) => c.dataset.actionMulti);
    w.props.actionIds = chosen.join(',');
    setDirty(true); drawPreview();
  });
  if (isStack) bindStackSettings(box, w);
  bindAppearanceFields(box);
  box.querySelector('[data-up]').onclick = () => {
    [page().widgets[wi - 1], page().widgets[wi]] = [page().widgets[wi], page().widgets[wi - 1]];
    setDirty(true); drawAll();
  };
  box.querySelector('[data-down]').onclick = () => {
    [page().widgets[wi + 1], page().widgets[wi]] = [page().widgets[wi], page().widgets[wi + 1]];
    setDirty(true); drawAll();
  };
  box.querySelector('[data-del]').onclick = () => deleteSelectedWidget();
}

const kindLabel = (kind) => ({
  lan: 'Wi-Fi', tailscale: 'Tailscale', local: t('Esta PC'),
  public: t('Pública'), other: t('Red'), 'link-local': t('Red local'),
}[kind] || kind);
// Drag and drop con Pointer Events (mouse y touch): fantasma que sigue al
// puntero e indicador de dónde cae. Al soltar, reordena y autoguardada.
function attachDrag(handle, getItems, onDrop) {
  handle.addEventListener('pointerdown', (startEvent) => {
    startEvent.preventDefault();
    startEvent.stopPropagation();
    const items = getItems();
    const itemEl = handle.closest('[data-widget-id],[data-page]');
    const from = items.indexOf(itemEl);
    if (from < 0) return;
    const rect = itemEl.getBoundingClientRect();
    const offsetX = startEvent.clientX - rect.left;
    const offsetY = startEvent.clientY - rect.top;
    let ghost = null, insertAt = from, moved = false;

    const clearIndicators = () => items.forEach((el) =>
      el.classList.remove('drop-before', 'drop-after'));
    const onMove = (e) => {
      if (!moved && Math.hypot(e.clientX - startEvent.clientX, e.clientY - startEvent.clientY) < 6) return;
      if (!moved) {
        moved = true;
        ghost = itemEl.cloneNode(true);
        ghost.classList.add('drag-ghost');
        ghost.style.width = `${rect.width}px`;
        ghost.style.height = `${rect.height}px`;
        document.body.appendChild(ghost);
        itemEl.classList.add('dragging');
      }
      ghost.style.left = `${e.clientX - offsetX}px`;
      ghost.style.top = `${e.clientY - offsetY}px`;
      const rects = items.map((el) => el.getBoundingClientRect());
      insertAt = insertionIndex(rects, e.clientX, e.clientY);
      clearIndicators();
      if (insertAt < items.length) items[insertAt].classList.add('drop-before');
      else if (items.length) items[items.length - 1].classList.add('drop-after');
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      ghost?.remove();
      itemEl.classList.remove('dragging');
      clearIndicators();
      if (!moved) return;
      const to = insertAt > from ? insertAt - 1 : insertAt;
      if (to !== from) onDrop(from, to);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

async function loadPairing() {
  const r = await api('/api/pairing');
  if (!r.ok) { $('#pairing-info').textContent = r.error; return; }
  const urls = (r.connections || []).map((u) =>
    `<li><span class="kind-tag">${esc(kindLabel(u.kind))}</span> <code>${esc(u.url)}</code></li>`).join('');
  $('#pairing-info').innerHTML =
    (r.qrSvg ? `<div class="qr-box">${r.qrSvg}</div>
      <p class="muted small center">${esc(t('Escaneá con la cámara del teléfono o desde la app Deck KNJ.'))}</p>` : '')
    + `${esc(t('Código para emparejar (un solo uso):'))}<br><span class="code-big">${esc(r.code)}</span>`
    + (urls ? `<ul class="plain-list conn-list">${urls}</ul>` : '')
    + (r.mdns ? `<p class="muted small">${esc(t('Descubrimiento mDNS activo:'))} <code>${esc(r.mdns.service)}</code></p>` : '')
    + `<div id="adb-info" class="muted small">${esc(t('USB: revisando adb…'))}</div>`;
  loadAdb();
  const d = await api('/api/devices');
  if (d.ok && Array.isArray(d.devices)) {
    // Nombres para el selector de layout sin pisar hasOwnLayout de config.
    const known = new Map(layoutDevices.map((dev) => [dev.id, dev]));
    layoutDevices = d.devices.map((dev) => ({ ...known.get(dev.id), ...dev,
      hasOwnLayout: dev.hasOwnLayout ?? known.get(dev.id)?.hasOwnLayout }));
    drawLayoutSelector();
  }
  const AVATARS = ['📱', '🖥️', '🎮', '🎙️', '🏠', '💼', '⭐', '🚀'];
  const COLORS = ['blue', 'violet', 'green', 'amber', 'rose', 'cyan'];
  $('#devices').innerHTML = d.ok && d.devices.length
    ? d.devices.map((dev) => {
      const since = dev.createdAt
        ? new Date(dev.createdAt).toLocaleDateString(locale()) : '';
      return `<li class="device-profile">
        <span class="profile-avatar profile-${esc(dev.color || 'blue')}">${esc(dev.avatar || '📱')}</span>
        <span class="device-main"><input data-profile-name="${esc(dev.id)}" value="${esc(dev.name)}" maxlength="60" aria-label="${esc(t('Nombre'))}">
        <span class="muted small">${esc(dev.hasOwnLayout ? t('layout propio') : t('usa el compartido'))} · ${esc(t('desde {date}', { date: since }))}</span></span>
        <select data-profile-avatar="${esc(dev.id)}" aria-label="Avatar">${AVATARS.map((a) =>
          `<option ${a === dev.avatar ? 'selected' : ''}>${a}</option>`).join('')}</select>
        <select data-profile-color="${esc(dev.id)}" aria-label="${esc(t('Color'))}">${COLORS.map((c) =>
          `<option value="${c}" ${c === dev.color ? 'selected' : ''}>${esc(t(c))}</option>`).join('')}</select>
        <button data-profile-save="${esc(dev.id)}">${esc(t('Guardar'))}</button>
        <button data-revoke="${esc(dev.id)}">${esc(t('Revocar'))}</button></li>`;
    }).join('')
    : `<li class="muted">${esc(t('Ningún teléfono emparejado todavía.'))}</li>`;
  $('#devices').querySelectorAll('[data-revoke]').forEach((b) => b.onclick = async () => {
    if (!confirm(t('¿Borrar este teléfono con su layout y sus datos? Los demás no se tocan.'))) return;
    await api(`/api/devices/${b.dataset.revoke}`, { method: 'DELETE' });
    if (currentLayout === `device:${b.dataset.revoke}`) currentLayout = 'shared';
    load();
  });
  $('#devices').querySelectorAll('[data-profile-save]').forEach((b) => b.onclick = async () => {
    const id = b.dataset.profileSave;
    const r = await api(`/api/devices/${id}`, { method: 'PATCH', body: JSON.stringify({
      name: document.querySelector(`[data-profile-name="${id}"]`).value,
      avatar: document.querySelector(`[data-profile-avatar="${id}"]`).value,
      color: document.querySelector(`[data-profile-color="${id}"]`).value,
    }) });
    if (r.ok) { loadPairing(); } else alert(r.error || t('No se pudo guardar'));
  });
}

$('#page-name-input').oninput = (e) => {
  page().name = e.target.value;
  setDirty(true);
  $('#preview-page-name').textContent = e.target.value;
  drawPages();
};
$('#del-page').onclick = () => {
  if (config.pages.length <= 1) return alert(t('Tiene que quedar al menos una página.'));
  if (!confirm(t('¿Borrar la página «{name}» con sus {n} módulos?',
    { name: page().name, n: page().widgets.length }))) return;
  const [removedPage] = config.pages.splice(selPage, 1);
  const removedIndex = selPage;
  selPage = Math.max(0, selPage - 1); selWidget = null;
  setDirty(true); drawAll();
  showUndo(t('Página «{name}» eliminada.', { name: removedPage.name }), () => {
    config.pages.splice(Math.min(removedIndex, config.pages.length), 0, removedPage);
    selPage = removedIndex; selWidget = null;
    setDirty(true); drawAll();
  });
};
$('#add-page').onclick = () => {
  config.pages.push({ name: t('Nueva página'), widgets: [] });
  selPage = config.pages.length - 1; selWidget = null;
  setDirty(true); drawAll();
};
$('#save').onclick = saveConfig;
async function loadAdb() {
  const box = $('#adb-info');
  if (!box) return;
  const r = await api('/api/connection');
  if (!r.ok) { box.textContent = ''; return; }
  if (r.mode === 'public') { box.textContent = t('USB/adb: solo en el agente local de tu PC.'); return; }
  if (!r.adb.present) {
    box.textContent = t('USB: adb no está instalado en esta PC. Instalá Android platform-tools para conectar por cable sin Wi-Fi.');
    return;
  }
  const ready = r.adb.devices.filter((d) => d.state === 'device');
  box.innerHTML = ready.length
    ? `${esc(t('USB: {n} teléfono(s) listo(s).', { n: ready.length }))} <button id="adb-reverse-btn">${esc(t('Activar USB (adb reverse)'))}</button>`
    : esc(t('USB: adb está, pero ningún teléfono listo. Conectá el cable, activá depuración USB y aceptá la huella.'));
  const btn = $('#adb-reverse-btn');
  if (btn) btn.onclick = async () => {
    btn.disabled = true; btn.textContent = t('Activando…');
    const res = await api('/api/connection/adb-reverse', { method: 'POST' });
    box.textContent = res.ok
      ? t('✓ USB activo: en el teléfono abrí {url} (o la app Deck KNJ con esa URL).', { url: res.url })
      : `✗ ${res.error || t('No se pudo')}`;
  };
}
$('#regen-code').onclick = async () => { await api('/api/pairing/regenerate', { method: 'POST' }); loadPairing(); };
$('#admin-token-btn').onclick = () => {
  adminToken = $('#admin-token').value.trim() || null;
  if (adminToken) localStorage.setItem('deck-admin-token', adminToken);
  load();
};
window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

// Orientación de la vista previa (persistida) + hora real en la barra de estado.
// El teléfono se renderiza a tamaño lógico real (390x844 vertical,
// 844x390 horizontal) y se escala con transform solo lo necesario para
// caber en la columna: el contenido se ve como en el panel real, sin
// tipografía miniatura.
const PHONE_SIZE = { portrait: [390, 844], landscape: [844, 390] };
function fitPhone() {
  const frame = $('#phone-frame'), scaler = $('#phone-scaler'), stage = $('#phone-stage');
  if (!frame || !scaler || !stage) return;
  const [w, h] = PHONE_SIZE[frame.dataset.orientation] || PHONE_SIZE.portrait;
  const availW = stage.clientWidth || w;
  // En escritorio la etapa tiene alto fijo (columna sticky); en móvil la
  // página scrollea, así que el alto disponible es casi todo el viewport.
  const availH = window.innerWidth <= 760
    ? Math.max(420, window.innerHeight - 170)
    : (stage.clientHeight || h);
  const scale = Math.min(1, availW / w, availH / h);
  scaler.style.width = `${Math.round(w * scale)}px`;
  scaler.style.height = `${Math.round(h * scale)}px`;
  frame.style.transform = `scale(${scale})`;
}
function applyOrientation(o) {
  const orient = o === 'landscape' ? 'landscape' : 'portrait';
  $('#phone-frame').dataset.orientation = orient;
  $('#orient-portrait').setAttribute('aria-pressed', String(orient === 'portrait'));
  $('#orient-landscape').setAttribute('aria-pressed', String(orient === 'landscape'));
  localStorage.setItem('deck-preview-orientation', orient);
  fitPhone();
  if (config) drawPreview();
}
window.addEventListener('resize', fitPhone);
$('#orient-portrait').onclick = () => applyOrientation('portrait');
$('#orient-landscape').onclick = () => applyOrientation('landscape');
applyOrientation(new URLSearchParams(location.search).get('orient')
  || localStorage.getItem('deck-preview-orientation'));
const tickStatus = () => {
  $('#status-time').textContent = new Date()
    .toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
};
tickStatus();
setInterval(tickStatus, 20000);
fitPhone();
requestAnimationFrame(fitPhone);
if (new URLSearchParams(location.search).has('select')) {
  const wanted = new URLSearchParams(location.search).get('select');
  const check = setInterval(() => {
    const first = (wanted && document.querySelector(
      `#preview .widget[data-widget-type="${CSS.escape(wanted)}"]`))
      || document.querySelector('#preview .widget[data-widget-id]');
    if (first) { first.click(); clearInterval(check); }
  }, 300);
}
if (new URLSearchParams(location.search).has('dragdemo')) {
  showEditorSection('phone');
  const check = setInterval(() => {
    const widgets = document.querySelectorAll('#preview .widget[data-widget-id]');
    if (widgets.length > 2) {
      widgets[1].classList.add('dragging');
      widgets[2].classList.add('drop-before');
      clearInterval(check);
    }
  }, 300);
}


// ---- Editor claro por pasos (v0.22.0; Conexiones v0.22.0) ----
const EDITOR_SECTIONS = {
  pages: { es: 'Páginas y widgets', pt: 'Páginas e widgets', en: 'Pages & widgets',
    help: { es: 'Creá páginas y agregá widgets. Tocá uno en el teléfono para ajustarlo.', pt: 'Crie páginas e adicione widgets. Toque em um no telefone para ajustar.', en: 'Create pages and add widgets. Tap one on the phone to adjust it.' },
    keys: 'pagina widget agregar modulo drag ordenar page add' },
  templates: { es: 'Plantillas', pt: 'Modelos', en: 'Templates',
    help: { es: 'Empezá con un diseño listo. Te avisa antes de reemplazar tu página.', pt: 'Comece com um design pronto. Avisamos antes de substituir sua página.', en: 'Start from a ready-made design. We warn you before replacing your page.' },
    keys: 'plantilla modelo diseno template layout' },
  appearance: { es: 'Apariencia', pt: 'Aparência', en: 'Appearance',
    help: { es: 'Colores y estilo de todo el panel y de esta página.', pt: 'Cores e estilo de todo o painel e desta página.', en: 'Colors and style for the whole panel and this page.' },
    keys: 'apariencia color tema fuente densidad esquinas appearance theme' },
  phone: { es: 'Teléfono y acceso', pt: 'Telefone e acesso', en: 'Phone & access',
    help: { es: 'Conectá tu teléfono con QR y elegí qué layout usa cada persona.', pt: 'Conecte seu telefone com QR e escolha o layout de cada pessoa.', en: 'Connect your phone with QR and choose each person’s layout.' },
    keys: 'telefono qr acceso pairing emparejar perfil layout persona token phone' },
  obs: { es: 'OBS', pt: 'OBS', en: 'OBS',
    help: { es: 'Conectá OBS una sola vez para controlar escenas y transmisión.', pt: 'Conecte o OBS uma vez para controlar cenas e transmissão.', en: 'Connect OBS once to control scenes and streaming.' },
    keys: 'obs escena stream grabar websocket puerto contrasena' },
  automation: { es: 'Automatización', pt: 'Automação', en: 'Automation',
    help: { es: 'Reglas, página automática y add-ons, todo en un lugar.', pt: 'Regras, página automática e add-ons, tudo em um lugar.', en: 'Rules, automatic page and add-ons, all in one place.' },
    keys: 'automatizacion reglas casa pagina automatica ventana addon' },
  connections: { es: 'Conexiones', pt: 'Conexões', en: 'Connections',
    help: { es: 'Casa, mensajes y servicios externos, configurados desde acá sin tocar variables.', pt: 'Casa, mensagens e serviços externos, configurados daqui sem mexer em variáveis.', en: 'Home, messaging and external services, configured here without touching variables.' },
    keys: 'conexiones home assistant mqtt slack knj webhook token casa broker canal' },
  pc: { es: 'Permisos de la PC', pt: 'Permissões do PC', en: 'PC permissions',
    help: { es: 'Qué puede hacer cada teléfono en esta PC: leer archivos/procesos/logs, descargar y, con nivel de control, finalizar procesos, abrir y desinstalar programas. Todo con auditoría.', pt: 'O que cada telefone pode fazer neste PC: ler arquivos/processos/logs, baixar e, com nível de controle, finalizar processos, abrir e desinstalar programas. Tudo com auditoria.', en: 'What each phone can do on this PC: read files/processes/logs, download and, with the control level, end processes, open and uninstall programs. All audited.' },
    keys: 'permisos pc archivos explorador leer descarga control procesos finalizar matar servicios programas abrir desinstalar entorno logs registro administrador elevado auditoria files explorer read download kill uninstall registry admin' },
  ai: { es: 'IA', pt: 'IA', en: 'AI',
    help: { es: 'Proveedores, claves, cuotas y precios de IA. Las claves quedan solo en tu agente.', pt: 'Provedores, chaves, cotas e preços de IA. As chaves ficam só no seu agente.', en: 'AI providers, keys, quotas and prices. Keys stay only in your agent.' },
    keys: 'ia ai proveedor clave api modelo cuota precio limite chat' },
  system: { es: 'Actualización y diagnóstico', pt: 'Atualização e diagnóstico', en: 'Update & diagnostics',
    help: { es: 'Versión, prueba completa, backups y exportar tu configuración.', pt: 'Versão, teste completo, backups e exportar sua configuração.', en: 'Version, full test, backups and export your settings.' },
    keys: 'actualizacion version diagnostico probar todo backup exportar importar logs errores update demo mdns carpetas claude codex opencode cursor sistema' },
};
let editorSection = 'pages';
const editorLang = () => (['es','pt','en'].includes(getLang()) ? getLang() : 'es');
function drawEditorNav() {
  const lang = editorLang();
  document.querySelectorAll('[data-nav-label]').forEach((el) => {
    el.textContent = EDITOR_SECTIONS[el.dataset.navLabel][lang];
  });
  document.querySelectorAll('[data-pane-label]').forEach((el) => {
    el.textContent = EDITOR_SECTIONS[el.dataset.paneLabel][lang];
  });
  document.querySelectorAll('[data-pane-help]').forEach((el) => {
    el.textContent = EDITOR_SECTIONS[el.dataset.paneHelp].help[lang];
  });
  const search = $('#settings-search');
  if (search) search.placeholder = { es: 'Buscar ajustes… (ej.: OBS, MQTT, backup)',
    pt: 'Buscar ajustes… (ex.: OBS, MQTT, backup)', en: 'Search settings… (e.g. OBS, MQTT, backup)' }[lang];
  const close = $('#settings-close');
  if (close) close.setAttribute('aria-label',
    { es: 'Cerrar ajustes', pt: 'Fechar ajustes', en: 'Close settings' }[lang]);
}
function showEditorSection(id) {
  if (!EDITOR_SECTIONS[id]) return;
  editorSection = id;
  document.querySelectorAll('[data-editor-pane]').forEach((pane) => {
    pane.hidden = pane.dataset.editorPane !== id;
  });
  document.querySelectorAll('[data-editor-section]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.editorSection === id));
  });
}
function initEditorNav() {
  drawEditorNav(); showEditorSection(editorSection);
  document.querySelectorAll('[data-editor-section]').forEach((btn) => {
    btn.onclick = () => { showEditorSection(btn.dataset.editorSection);
      if (btn.dataset.editorSection === 'pc') loadPcPermissions(); };
  });
  $('#go-connections')?.addEventListener('click', () => showEditorSection('connections'));
  $('#settings-close')?.addEventListener('click', () => {
    selWidget = null; drawPreview(); drawSettings();
  });
  const search = $('#settings-search'), results = $('#settings-search-results');
  if (!search || !results) return;
  const norm = (v) => String(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // v0.22.0: el buscador también encuentra cada conexión y lleva a su
  // tarjeta (resaltada), no solo al paso.
  const SEARCH_ITEMS = [
    { section: 'connections', target: 'connection-homeAssistant',
      label: { es: 'Home Assistant', pt: 'Home Assistant', en: 'Home Assistant' },
      keys: 'home assistant ha token casa url' },
    { section: 'connections', target: 'connection-mqtt',
      label: { es: 'MQTT', pt: 'MQTT', en: 'MQTT' },
      keys: 'mqtt broker topics usuario contrasena client id' },
    { section: 'connections', target: 'connection-slack',
      label: { es: 'Slack', pt: 'Slack', en: 'Slack' },
      keys: 'slack token bot canal xoxb' },
    { section: 'connections', target: 'connection-knj',
      label: { es: 'Estado KNJ', pt: 'Estado KNJ', en: 'KNJ status' },
      keys: 'knj estado crm bots json bearer token' },
    { section: 'connections', target: 'connection-webhooks',
      label: { es: 'Webhooks salientes', pt: 'Webhooks de saída', en: 'Outgoing webhooks' },
      keys: 'webhook hosts permitidos post reglas' },
    { section: 'pc', target: 'pc-permissions',
      label: { es: 'Permisos de la PC / explorador de archivos', pt: 'Permissões do PC / explorador de arquivos', en: 'PC permissions / file explorer' },
      keys: 'permisos pc archivos explorador leer descarga registro logs procesos servicios administrador elevado' },
    { section: 'ai', target: 'connection-ai',
      label: { es: 'Proveedores de IA', pt: 'Provedores de IA', en: 'AI providers' },
      keys: 'ia ai proveedor clave api key modelo cuota precio limite' },
    { section: 'system', target: 'connection-update',
      label: { es: 'Actualización automática', pt: 'Atualização automática', en: 'Automatic updates' },
      keys: 'actualizacion automatica update horas releases' },
    { section: 'system', target: 'connection-system',
      label: { es: 'Sistema: demo, mDNS y carpetas', pt: 'Sistema: demo, mDNS e pastas', en: 'System: demo, mDNS and folders' },
      keys: 'sistema demo mdns carpetas sesiones claude codex opencode cursor' },
  ];
  const drawResults = () => {
    const q = norm(search.value.trim());
    if (!q) { results.hidden = true; results.innerHTML = ''; return; }
    const lang = editorLang();
    const sectionHits = Object.entries(EDITOR_SECTIONS).filter(([, s]) =>
      norm(`${s.es} ${s.pt} ${s.en} ${s.keys}`).includes(q))
      .map(([id, s]) => ({ section: id, target: null, label: s[lang] }));
    const itemHits = SEARCH_ITEMS.filter((item) =>
      norm(`${item.label.es} ${item.label.pt} ${item.label.en} ${item.keys}`).includes(q))
      .map((item) => ({ section: item.section, target: item.target,
        label: item.label[lang] }));
    const hits = [...itemHits, ...sectionHits].slice(0, 10);
    results.innerHTML = hits.length ? hits.map((hit) =>
      `<button type="button" data-search-section="${hit.section}" ${hit.target ? `data-search-target="${hit.target}"` : ''}><span>${esc(hit.label)}</span><small>${esc(EDITOR_SECTIONS[hit.section][lang])} →</small></button>`).join('')
      : `<button type="button" disabled><span>${esc({es:'Sin resultados. Probá OBS, MQTT o backup.',pt:'Sem resultados. Tente OBS, MQTT ou backup.',en:'No results. Try OBS, MQTT or backup.'}[lang])}</span></button>`;
    results.hidden = false;
    results.querySelectorAll('[data-search-section]').forEach((btn) => {
      btn.onclick = () => { showEditorSection(btn.dataset.searchSection);
        results.hidden = true; search.value = '';
        const target = btn.dataset.searchTarget
          ? document.getElementById(btn.dataset.searchTarget)
          : document.querySelector(`[data-editor-pane="${btn.dataset.searchSection}"]`);
        target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        if (btn.dataset.searchTarget && target) {
          target.classList.add('connection-highlight');
          target.focus({ preventScroll: true });
          setTimeout(() => target.classList.remove('connection-highlight'), 1800);
        } };
    });
  };
  search.addEventListener('input', drawResults);
  search.addEventListener('focus', drawResults);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.editor-search-box')) results.hidden = true;
  });
}

// Idioma: selector en el header. Al cambiar se re-dibuja todo sin perder
// config, página ni widget seleccionado.
const langSelect = mountLangSelector($('#editor-lang'), () => {
  applyI18n(document);
  drawEditorNav();
  if (langSelect) {
    langSelect.value = getLang();
    langSelect.setAttribute('aria-label', t('Idioma'));
    langSelect.title = t('Idioma');
  }
  tickStatus();
  initUpdateBanner({ api, mount: $('#update-slot') });
  initVersionBadge({ api, badge: $('#app-version'), info: $('#update-info') });
  if (config) {
    drawAll();
    setDirty(dirty);
    loadPairing();
    connectionsUI.render();
    loadObsConfig();
    loadAutomation();
    loadOnboarding();
    loadDiagnostics(false);
  }
});
applyI18n(document);
initEditorNav();
for (const id of ['#status', '#pairing-info', '#obs-status', '#automation-info']) {
  const el = $(id);
  if (el) el.textContent = t('Cargando…');
}
initUpdateBanner({ api, mount: $('#update-slot') });
initVersionBadge({ api, badge: $('#app-version'), info: $('#update-info') });

load();



// ---- Página automática por ventana + add-ons (v0.20.0) ----
async function loadActivePage() {
  const box = $('#active-page-state');
  if (!box) return;
  const r = await api('/api/active-page').catch(() => null);
  if (!r?.ok) { box.textContent = '—'; return; }
  $('#active-page-enabled').checked = Boolean(r.activePage.enabled);
  $('#active-page-rules').value = (r.activePage.rules || [])
    .map((rule) => `${rule.match} = ${rule.page}`).join('\n');
  const st = r.state || {};
  box.textContent = !r.local
    ? t('Solo funciona con el agente local en tu PC.')
    : st.error || (st.window
      ? `${st.window.app || ''} ${st.window.title || ''}`.trim()
      : t('Sin ventana detectada todavía.'));
  const addonsBox = $('#addons-info');
  const a = await api('/api/addons').catch(() => null);
  if (addonsBox && a?.ok) {
    addonsBox.innerHTML = a.addons.length
      ? a.addons.map((addon) => `<div><b>${esc(addon.name)}</b> v${esc(addon.version)}
          · ${addon.widgets.length} widget(s)</div>`).join('')
        + (a.errors.length
          ? `<div class="bad-text">${a.errors.map((e) =>
            `${esc(e.file)}: ${esc(e.errors.join(' · '))}`).join('<br>')}</div>` : '')
      : esc(t('Ninguno. Poné un manifiesto JSON en data/addons/ (sin código).'));
  }
}
$('#active-page-save')?.addEventListener('click', async () => {
  const rules = ($('#active-page-rules').value || '').split('\n')
    .map((line) => line.split('='))
    .filter((parts) => parts.length >= 2)
    .map((parts) => ({ match: parts[0].trim(),
      page: parts.slice(1).join('=').trim() }))
    .filter((rule) => rule.match && rule.page);
  const r = await api('/api/active-page', { method: 'POST',
    body: JSON.stringify({ enabled: $('#active-page-enabled').checked, rules }) });
  if (r.ok) loadActivePage();
  else alert(r.error || t('No se pudo guardar'));
});

// ---- Primer uso + diagnóstico + backup + export/import (v0.20.0) ----
async function loadOnboarding() {
  const box = $('#onboarding-info');
  if (!box) return;
  const r = await api('/api/onboarding').catch(() => null);
  if (!r?.ok) {
    box.textContent = t('Sin acceso admin: pegá el token admin en «Acceso y teléfono».');
    return;
  }
  box.innerHTML = `<ol class="onboarding-steps">${r.steps.map((step) => `
    <li class="${step.done ? 'done' : 'pending'}">
      <span>${step.done ? '✓' : '○'}</span>
      <span><b>${esc(t(step.label))}</b><br><span class="muted small">${esc(step.detail)}</span>
      ${step.fix && !step.done ? `<br><span class="muted small">→ ${esc(step.fix)}</span>` : ''}</span>
    </li>`).join('')}</ol>`;
  const select = $('#onboarding-template');
  if (select && templates.length) {
    const current = select.value || r.onboarding.templateId || 'inicio';
    select.innerHTML = templates.map((tpl) => {
      const local = localTemplate(tpl);
      return `<option value="${esc(tpl.id)}">${esc(local.name)}</option>`;
    }).join('');
    select.value = [...select.options].some((o) => o.value === current) ? current : 'inicio';
  }
  const doneBtn = $('#onboarding-done');
  if (doneBtn) doneBtn.textContent = r.onboarding.completedAt
    ? t('✓ Primer uso completado') : t('Listo, ya funciona');
}
$('#onboarding-apply-template')?.addEventListener('click', async () => {
  const id = $('#onboarding-template')?.value;
  if (!id || !config) return;
  const r = await api(`/api/templates/${id}`);
  if (!r.ok) return;
  const existing = config.pages.findIndex((pg) => pg.name === r.page.name);
  if (existing >= 0) selPage = existing;
  else { config.pages.push(r.page); selPage = config.pages.length - 1; }
  selWidget = null; setDirty(true); drawAll();
  await api('/api/onboarding', { method: 'POST',
    body: JSON.stringify({ templateId: id }) });
  loadOnboarding();
});
async function runDiagnostics() {
  showEditorSection('system');
  await loadDiagnostics(true);
  loadOnboarding();
}
$('#onboarding-test')?.addEventListener('click', runDiagnostics);
$('#diagnostics-run')?.addEventListener('click', runDiagnostics);
$('#onboarding-done')?.addEventListener('click', async () => {
  await api('/api/onboarding', { method: 'POST',
    body: JSON.stringify({ completed: true }) });
  loadOnboarding();
});
function drawBackups(backups = []) {
  const box = $('#backup-list');
  if (!box) return;
  box.innerHTML = backups.length
    ? `<ul class="plain-list">${backups.slice(0, 8).map((b) => `<li>
        <span><b>${esc(new Date(b.createdAt).toLocaleString(locale()))}</b>
        <span class="muted small">${esc(b.reason)} · ${b.files.length} ${esc(t('archivo(s)'))}</span></span>
        <button data-backup-restore="${esc(b.id)}">${esc(t('Restaurar'))}</button></li>`).join('')}</ul>`
    : esc(t('Todavía no hay backups.'));
  box.querySelectorAll('[data-backup-restore]').forEach((btn) => btn.onclick = async () => {
    if (!confirm(t('¿Restaurar este backup? Antes se crea otro con el estado actual.'))) return;
    const r = await api('/api/backup/restore', { method: 'POST',
      body: JSON.stringify({ id: btn.dataset.backupRestore }) });
    alert(r.ok
      ? (r.restartRequired ? r.error : t('✓ Backup restaurado.'))
      : `✗ ${r.error || t('No se pudo restaurar')}`);
    if (r.ok && !r.restartRequired) load();
  });
}
function drawLogs(logs = []) {
  const box = $('#logs-info');
  if (!box) return;
  const errors = logs.filter((l) => l.level === 'error');
  const rows = (errors.length ? errors : logs).slice(0, 12);
  box.innerHTML = rows.length
    ? `<ul class="plain-list log-list">${rows.map((l) => `<li>
        <span class="${l.level === 'error' ? 'bad-text' : ''}">${l.level === 'error' ? '✗' : l.level === 'warn' ? '⚠' : '·'}</span>
        <span><span class="muted small">${esc(new Date(l.at).toLocaleString(locale()))}</span><br>${esc(l.message)}</span>
      </li>`).join('')}</ul>`
    : esc(t('Sin errores registrados.'));
}
async function loadDiagnostics(deep = false) {
  const box = $('#diagnostics-info');
  if (!box) return;
  if (deep) box.textContent = t('Probando todo…');
  const r = await api(deep ? '/api/diagnostics?deep=1' : '/api/diagnostics')
    .catch(() => null);
  if (!r?.ok) {
    box.textContent = t('Sin acceso admin: pegá el token admin en «Acceso y teléfono».');
    return;
  }
  const icon = { ok: '●', warn: '●', error: '●', info: '○' };
  box.innerHTML = `<ul class="plain-list diagnostics-list">${r.checks.map((c) => `<li>
      <span class="diag-${esc(c.status)}">${icon[c.status] || '○'}</span>
      <span><b>${esc(t(c.label))}</b><br><span class="muted small">${esc(c.detail)}</span>
      ${c.fix ? `<br><span class="muted small">→ ${esc(c.fix)}</span>` : ''}</span>
    </li>`).join('')}</ul>`;
  drawBackups(r.backups || []);
  drawLogs(r.logs || []);
}
$('#backup-create')?.addEventListener('click', async () => {
  const r = await api('/api/backup', { method: 'POST', body: JSON.stringify({}) });
  if (r.ok) { drawBackups(r.backups); loadDiagnostics(false); }
  else alert(r.error || t('No se pudo crear el backup'));
});
$('#logs-clear')?.addEventListener('click', async () => {
  const r = await api('/api/logs/clear', { method: 'POST' });
  if (r.ok) drawLogs(r.logs);
});
$('#config-export')?.addEventListener('click', async () => {
  const r = await api(`/api/export?layout=${encodeURIComponent(currentLayout)}`);
  if (!r.ok) return alert(r.error || t('No se pudo exportar'));
  const blob = new Blob([JSON.stringify(r.export, null, 2)],
    { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `deck-knj-${currentLayout.replace(':', '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('#config-import')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { return alert(t('Ese archivo no es un JSON válido.')); }
  if (!confirm(t('¿Importar esta configuración en el layout actual? Antes se crea un backup.'))) return;
  const r = await api('/api/import', { method: 'POST',
    body: JSON.stringify({ layout: currentLayout, data }) });
  if (!r.ok) return alert(`✗ ${r.errors?.join(' · ') || r.error || t('No se pudo importar')}`);
  alert(t('✓ Configuración importada.'));
  load();
});

// ---- OBS: configuración desde el editor (v0.15.1) ----
let obsHasPassword = false;
function obsStatusText(obs) {
  if (!obs?.configured) return t('○ Sin configurar: cargá host, puerto y contraseña y tocá Guardar OBS.');
  const target = `${obs.tls ? 'wss' : 'ws'}://${obs.host}:${obs.port}`;
  if (obs.connected) {
    return `● ${t('Conectado a OBS')} (${target})`
      + (obs.currentScene ? ` · ${t('escena')}: ${obs.currentScene}` : '');
  }
  return `○ ${t('Desconectado')} (${target})`
    + (obs.lastError || obs.error ? ` · ${obs.lastError || obs.error}` : '');
}
function drawObsStatus(obs, message = null) {
  const box = $('#obs-status');
  if (!box) return;
  box.textContent = message || obsStatusText(obs);
  if (obs) {
    obsHasPassword = Boolean(obs.hasPassword);
    $('#obs-host').value = obs.host || '127.0.0.1';
    $('#obs-port').value = obs.port || 4455;
    $('#obs-tls').value = obs.tls ? '1' : '0';
    const pass = $('#obs-password');
    pass.value = '';
    pass.placeholder = obsHasPassword
      ? t('Guardada (dejalo vacío para conservarla)') : t('Sin contraseña');
    $('#obs-clear-password').checked = false;
  }
}
async function loadObsConfig() {
  const box = $('#obs-status');
  if (!box) return;
  const r = await api('/api/obs/config').catch(() => null);
  if (!r?.ok) {
    box.textContent = t('Sin acceso admin: pegá el token admin en «Acceso y teléfono» para configurar OBS.');
    return;
  }
  drawObsStatus(r.obs);
}
function obsFormBody() {
  const password = $('#obs-password').value;
  const body = {
    host: $('#obs-host').value.trim(),
    port: Number($('#obs-port').value),
    tls: $('#obs-tls').value === '1',
  };
  if ($('#obs-clear-password').checked) body.password = '';
  else if (password) body.password = password;
  // Sin password en el body = conservar la guardada (nunca viaja de vuelta).
  return body;
}
async function obsSubmit(path, saving) {
  const saveBtn = $('#obs-save'), testBtn = $('#obs-test');
  saveBtn.disabled = true; testBtn.disabled = true;
  drawObsStatus(null, t('Conectando con OBS…'));
  const r = await api(path, {
    method: saving ? 'PUT' : 'POST', body: JSON.stringify(obsFormBody()),
  }).catch((e) => ({ ok: false, error: e.message }));
  saveBtn.disabled = false; testBtn.disabled = false;
  if (saving && r.ok) {
    drawObsStatus(r.obs, r.connected
      ? `✓ ${t('Guardado y conectado a OBS')}${r.currentScene ? ` · ${t('escena')}: ${r.currentScene}` : ''}`
      : `✓ ${t('Guardado, pero OBS no respondió')}: ${r.error || obsStatusText(r.obs)}`);
    return;
  }
  if (!saving && r.ok) {
    const fresh = await api('/api/obs/config').catch(() => null);
    drawObsStatus(fresh?.obs || r.obs,
      `✓ ${t('Conexión OK con OBS')}${r.currentScene ? ` · ${t('escena')}: ${r.currentScene}` : ''}`);
    return;
  }
  const fresh = await api('/api/obs/config').catch(() => null);
  drawObsStatus(fresh?.obs || r.obs,
    `✗ ${r.errors?.join(' · ') || r.error || t('No se pudo conectar con OBS.')}`);
}
$('#obs-save')?.addEventListener('click', () => obsSubmit('/api/obs/config', true));
$('#obs-test')?.addEventListener('click', () => obsSubmit('/api/obs/config/test', false));

// ---- Eliminar módulos con deshacer ----
let undoState = null, undoTimer = null;
function showUndo(message, restore) {
  clearTimeout(undoTimer);
  document.querySelector('.undo-toast')?.remove();
  const toast = document.createElement('div');
  toast.className = 'undo-toast';
  toast.setAttribute('role', 'status');
  toast.innerHTML = `<span>${esc(message)}</span><button type="button">${esc(t('Deshacer'))}</button>`;
  document.body.appendChild(toast);
  undoState = { restore };
  toast.querySelector('button').onclick = () => {
    undoState?.restore();
    undoState = null;
    toast.remove();
  };
  undoTimer = setTimeout(() => { toast.remove(); undoState = null; }, 7000);
}
function deleteSelectedWidget() {
  const w = widget();
  if (!w) return;
  const def = registry.find((r) => r.id === w.type);
  const name = def ? localDef(def).name : w.type;
  if (widgetHasUserData(w)
      && !confirm(t('«{name}» puede tener datos tuyos (notas/tareas). ¿Eliminar el módulo?',
        { name }))) {
    return;
  }
  const result = removeWidget(config.pages, selPage, w.id);
  if (!result.removed) return;
  config.pages = result.pages;
  selWidget = null;
  setDirty(true); drawAll();
  showUndo(t('Módulo «{name}» eliminado.', { name }), () => {
    config.pages = restoreWidget(config.pages, result.removed);
    selPage = Math.min(result.removed.pageIndex, config.pages.length - 1);
    selWidget = result.removed.widget.id;
    setDirty(true); drawAll();
  });
}
document.addEventListener('keydown', (e) => {
  if (!['Delete', 'Backspace'].includes(e.key) || !selWidget) return;
  const target = e.target;
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
  e.preventDefault();
  deleteSelectedWidget();
});

// ---- Automatización y casa: reglas, MQTT, Home Assistant ----
let automationRules = [], haEntities = [];
const triggerLabel = (type) => ({
  schedule: t('Horario (cron)'), webhook: t('Webhook entrante'),
  stat: t('Umbral de stat'), 'ai-quota': t('Cuota IA'), site: t('Sitio caído'),
}[type] || type);
const actionLabel = (type) => ({
  action: t('Acción permitida'), webhook: t('Webhook saliente'),
  notify: t('Notificar al panel'), page: t('Cambiar página'),
  mqtt: t('Publicar MQTT'), ha: 'Home Assistant', log: t('Registrar evento'),
}[type] || type);
const TRIGGER_TYPES = ['schedule', 'webhook', 'stat', 'ai-quota', 'site'];
const ACTION_TYPES = ['action', 'webhook', 'notify', 'page', 'mqtt', 'ha', 'log'];
const METRICS = ['cpu.percent', 'ram.usedPercent', 'disk.usedPercent',
  'temperature.celsius', 'pcBattery.percent', 'gpu.percent', 'load1',
  'device.battery', 'device.storagePercent'];
function describeRule(r) {
  const tr = r.trigger, a = r.action;
  const trig = tr.type === 'schedule' ? `cron ${tr.cron}`
    : tr.type === 'webhook' ? t('webhook con secreto')
    : tr.type === 'stat' ? `${tr.metric} ${tr.operator} ${tr.threshold}`
    : tr.type === 'ai-quota' ? t('cuota IA ≥ {n}%', { n: tr.threshold })
    : t('sitio caído {url}', { url: tr.url });
  const act = a.type === 'action' ? t('acción {id}', { id: a.actionId })
    : a.type === 'webhook' ? `POST ${a.url}`
    : a.type === 'notify' ? t('notificar «{message}»', { message: a.message || '' })
    : a.type === 'page' ? t('página {page}', { page: a.page })
    : a.type === 'mqtt' ? `MQTT ${a.topic} = ${a.payload ?? ''}`
    : a.type === 'ha' ? `HA ${a.entityId} ${a.service}` : t('registrar evento');
  return `${trig} → ${act}${r.requiresApproval ? ` · ${t('requiere aprobación')}` : ''}`;
}
async function loadAutomation() {
  const info = $('#automation-info');
  if (!info) return;
  const [cfg, rules, hist] = await Promise.all([
    api('/api/automation/config-info').catch(() => null),
    api('/api/automation/rules').catch(() => null),
    api('/api/automation/history').catch(() => null),
  ]);
  if (!cfg?.ok) {
    info.textContent = t('Sin acceso admin: pegá el token admin en «Acceso y teléfono» para gestionar reglas, MQTT y Home Assistant.');
    return;
  }
  automationRules = rules?.rules || [];
  const mqtt = cfg.mqtt, ha = cfg.ha;
  info.innerHTML = `<ul class="plain-list">
    <li><b>MQTT:</b> ${mqtt.configured
      ? `${esc(t('{state} a {host}:{port} · {n} topics', {
          state: mqtt.connected ? t('● conectado') : t('○ sin conexión'),
          host: mqtt.host, port: mqtt.port, n: mqtt.subscriptions.length,
        }))}${mqtt.lastError ? `<br><span class="muted small">${esc(mqtt.lastError)}</span>` : ''}`
      : esc(t('sin configurar: cargalo en Conexiones'))}</li>
    <li><b>Home Assistant:</b> ${ha.configured
      ? esc(t('configurado ({host})', { host: ha.host }))
      : esc(ha.error || t('sin configurar: cargalo en Conexiones'))}</li>
    <li><b>${esc(t('Webhooks salientes:'))}</b> ${cfg.webhookHosts.length
      ? esc(t('hosts permitidos: {hosts}', { hosts: cfg.webhookHosts.join(', ') }))
      : esc(t('ningún host permitido todavía: cargalos en Conexiones'))}</li>
    </ul>
    ${ha.configured ? `<button id="ha-discover">${esc(t('Descubrir entidades HA'))}</button><div id="ha-entities" class="muted small"></div>` : ''}`;
  const discover = $('#ha-discover');
  if (discover) discover.onclick = async () => {
    discover.disabled = true; discover.textContent = t('Buscando…');
    const r = await api('/api/ha/entities?refresh=1');
    discover.disabled = false; discover.textContent = t('Descubrir entidades HA');
    if (!r.ok) { $('#ha-entities').textContent = r.error || t('Sin datos'); return; }
    haEntities = r.entities;
    const usable = haEntities.filter((e) =>
      ['switch', 'light', 'scene', 'script', 'climate', 'sensor', 'input_boolean', 'fan', 'cover', 'lock'].includes(e.domain));
    $('#ha-entities').innerHTML = `${esc(t('{n} entidades ({usable} usables en widgets).',
      { n: haEntities.length, usable: usable.length }))} `
      + esc(t('Ya podés elegirlas en los ajustes de cada widget HA.'))
      + `<ul class="plain-list">${usable.slice(0, 30).map((e) =>
        `<li><code>${esc(e.entityId)}</code> — ${esc(e.name)} · ${esc(e.state)}</li>`).join('')}</ul>`;
    drawSettings();
  };
  drawRules();
  drawRuleForm();
  const list = (hist?.history || []).slice(0, 10);
  $('#rules-history').innerHTML = list.length
    ? `<ul class="plain-list">${list.map((h) => `<li>${h.ok ? '✓' : '✗'} <b>${esc(h.ruleName)}</b>
        <span class="muted small">${new Date(h.at).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
        · ${esc(h.reason || '')} · ${esc(h.detail || '')}</span></li>`).join('')}</ul>`
    : esc(t('Todavía no se disparó ninguna regla.'));
}
function drawRules() {
  const box = $('#rules-list');
  if (!automationRules.length) {
    box.innerHTML = `<p class="muted small">${esc(t('Sin reglas todavía. Creá la primera abajo.'))}</p>`;
    return;
  }
  box.innerHTML = automationRules.map((r) => `<div class="rule-item">
    <div class="rule-head"><b>${esc(r.name)}</b>
      <span class="kind-tag">${esc(r.enabled ? t('activa') : t('pausada'))}</span></div>
    <div class="muted small">${esc(describeRule(r))}</div>
    ${r.trigger.type === 'webhook' && r.trigger.secret
      ? `<div class="muted small">POST <code>/api/automation/webhook/${esc(r.id)}</code><br>
         Header <code>x-deck-secret: ${esc(r.trigger.secret)}</code></div>` : ''}
    <div class="ai-row">
      <button data-rule-run="${r.id}">${esc(t('▶ Probar'))}</button>
      <button data-rule-toggle="${r.id}">${esc(r.enabled ? t('Pausar') : t('Activar'))}</button>
      <button data-rule-del="${r.id}" class="danger-ghost">${esc(t('Borrar'))}</button>
    </div></div>`).join('');
  box.querySelectorAll('[data-rule-run]').forEach((b) => b.onclick = async () => {
    const r = await api(`/api/automation/rules/${b.dataset.ruleRun}/run`, { method: 'POST' });
    alert(r.pendingApproval ? t('Quedó esperando aprobación en el panel.')
      : r.ok ? `✓ ${r.label || t('Ejecutada')}` : `✗ ${r.error || t('No se pudo')}`);
    loadAutomation();
  });
  box.querySelectorAll('[data-rule-toggle]').forEach((b) => b.onclick = async () => {
    const rule = automationRules.find((r) => r.id === b.dataset.ruleToggle);
    await api(`/api/automation/rules/${rule.id}`, { method: 'PUT',
      body: JSON.stringify({ enabled: !rule.enabled }) });
    loadAutomation();
  });
  box.querySelectorAll('[data-rule-del]').forEach((b) => b.onclick = async () => {
    if (!confirm(t('¿Borrar esta regla?'))) return;
    await api(`/api/automation/rules/${b.dataset.ruleDel}`, { method: 'DELETE' });
    loadAutomation();
  });
}
function drawRuleForm() {
  const box = $('#rule-form');
  const actionOptions = actionCatalog
    .filter((a) => a.disponible && !a.requiresConfirmacion)
    .map((a) => `<option value="${esc(a.id)}">${esc(a.icon || '▶')} ${esc(a.name)}</option>`).join('');
  const pageOptions = (config?.pages || []).map((p) =>
    `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');
  box.innerHTML = `<div class="rule-form">
    <label class="field">${esc(t('Nombre'))}<input id="rf-name" placeholder="${esc(t('Ej. Avisar CPU alta'))}"></label>
    <label class="field">${esc(t('Disparador'))}<select id="rf-trigger">
      ${TRIGGER_TYPES.map((v) => `<option value="${v}">${esc(triggerLabel(v))}</option>`).join('')}
    </select></label>
    <div data-trig="schedule"><label class="field">${esc(t('Cron (min hora día mes día-semana)'))}
      <input id="rf-cron" placeholder="0 9 * * 1-5"></label></div>
    <div data-trig="stat" hidden>
      <label class="field">${esc(t('Métrica'))}<select id="rf-metric">
        ${METRICS.map((m) => `<option>${m}</option>`).join('')}</select></label>
      <label class="field">${esc(t('Condición'))}<span class="inline">
        <select id="rf-operator"><option>&gt;</option><option>&gt;=</option><option>&lt;</option><option>&lt;=</option></select>
        <input id="rf-threshold" inputmode="decimal" placeholder="80"></span></label>
    </div>
    <div data-trig="ai-quota" hidden><label class="field">${esc(t('Umbral de cuota'))}
      <select id="rf-quota"><option value="80">80%</option><option value="100">100%</option></select></label></div>
    <div data-trig="site" hidden><label class="field">${esc(t('URL a vigilar'))}
      <input id="rf-site-url" placeholder="https://tuweb.knjpro.site"></label></div>
    <div data-trig="webhook" hidden><p class="muted small">${esc(t('El agente genera el secreto; se muestra en la regla creada.'))}</p></div>
    <label class="field">${esc(t('Acción'))}<select id="rf-action">
      ${ACTION_TYPES.map((v) => `<option value="${v}">${esc(actionLabel(v))}</option>`).join('')}
    </select></label>
    <div data-act="action"><label class="field">${esc(t('Acción permitida'))}
      <select id="rf-action-id">${actionOptions || `<option value="">${esc(t('Sin acciones disponibles'))}</option>`}</select></label></div>
    <div data-act="webhook" hidden><label class="field">${esc(t('URL destino (host permitido)'))}
      <input id="rf-webhook-url" placeholder="https://…"></label></div>
    <div data-act="notify" hidden><label class="field">${esc(t('Mensaje'))}
      <input id="rf-message" placeholder="${esc(t('Aviso para el panel'))}"></label></div>
    <div data-act="page" hidden><label class="field">${esc(t('Página'))}
      <select id="rf-page">${pageOptions}</select></label></div>
    <div data-act="mqtt" hidden>
      <label class="field">Topic<input id="rf-mqtt-topic" placeholder="casa/luz/set"></label>
      <label class="field">Payload<input id="rf-mqtt-payload" placeholder="ON"></label></div>
    <div data-act="ha" hidden>
      <label class="field">${esc(t('Entidad'))}<input id="rf-ha-entity" placeholder="light.living"></label>
      <label class="field">${esc(t('Servicio'))}<select id="rf-ha-service">
        <option>turn_on</option><option>turn_off</option><option>toggle</option>
      </select></label></div>
    <div data-act="log" hidden><label class="field">${esc(t('Texto del evento'))}
      <input id="rf-log-message" placeholder="${esc(t('Evento registrado'))}"></label></div>
    <label class="check-line"><input type="checkbox" id="rf-approval">
      ${esc(t('Requiere aprobación en el panel antes de ejecutar'))}</label>
    <button id="rf-create" class="primary">${esc(t('Crear regla'))}</button>
    <div id="rf-error" class="muted small"></div>
  </div>`;
  const sync = () => {
    const tr = $('#rf-trigger').value, a = $('#rf-action').value;
    box.querySelectorAll('[data-trig]').forEach((d) => { d.hidden = d.dataset.trig !== tr; });
    box.querySelectorAll('[data-act]').forEach((d) => { d.hidden = d.dataset.act !== a; });
  };
  $('#rf-trigger').onchange = sync;
  $('#rf-action').onchange = sync;
  sync();
  $('#rf-create').onclick = async () => {
    const tr = $('#rf-trigger').value, a = $('#rf-action').value;
    const body = {
      name: $('#rf-name').value.trim() || t('Regla sin nombre'),
      requiresApproval: $('#rf-approval').checked,
      trigger: { type: tr },
      action: { type: a },
    };
    if (tr === 'schedule') body.trigger.cron = $('#rf-cron').value.trim();
    if (tr === 'stat') {
      body.trigger.metric = $('#rf-metric').value;
      body.trigger.operator = $('#rf-operator').value;
      body.trigger.threshold = Number($('#rf-threshold').value);
    }
    if (tr === 'ai-quota') body.trigger.threshold = Number($('#rf-quota').value);
    if (tr === 'site') body.trigger.url = $('#rf-site-url').value.trim();
    if (a === 'action') body.action.actionId = $('#rf-action-id').value;
    if (a === 'webhook') body.action.url = $('#rf-webhook-url').value.trim();
    if (a === 'notify') body.action.message = $('#rf-message').value.trim();
    if (a === 'page') body.action.page = $('#rf-page').value;
    if (a === 'mqtt') {
      body.action.topic = $('#rf-mqtt-topic').value.trim();
      body.action.payload = $('#rf-mqtt-payload').value;
    }
    if (a === 'ha') {
      body.action.entityId = $('#rf-ha-entity').value.trim();
      body.action.service = $('#rf-ha-service').value;
    }
    if (a === 'log') body.action.message = $('#rf-log-message').value.trim();
    const r = await api('/api/automation/rules', { method: 'POST', body: JSON.stringify(body) });
    if (!r.ok) {
      $('#rf-error').textContent = '✗ ' + (r.errors?.join(' · ') || r.error || t('No se pudo crear'));
      return;
    }
    loadAutomation();
  };
}
