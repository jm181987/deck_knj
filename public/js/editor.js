import { RENDERERS } from './widgets.js?v=0.7.0';
import { insertionIndex, moveItem } from './reorder.js?v=0.7.0';

// Editor visual de Deck KNJ: páginas a la izquierda, vista previa tipo
// teléfono en el centro, paleta y ajustes a la derecha.
// Funciona desde localhost sin token, o con token admin (Coolify).
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let adminToken = localStorage.getItem('deck-admin-token');
let registry = [], templates = [], config = null, stats = null, webhooks = {}, aiProviders = [];
let selPage = 0, selWidget = null, dirty = false;

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}) },
  });
  return res.json();
}
const uid = () => 'w' + Math.random().toString(36).slice(2, 10);
const page = () => config.pages[selPage];
const widget = () => page()?.widgets.find((w) => w.id === selWidget) || null;

let autosaveTimer = null;
function setDirty(v, msg) {
  dirty = v;
  const el = $('#status');
  el.className = 'save-state' + (v ? ' dirty' : ' saved');
  el.textContent = msg || (v ? '● Guardando…' : '✓ Guardado · el panel se actualiza solo');
  if (v && config) {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(saveConfig, 700);
  }
}
async function saveConfig() {
  if (!config) return;
  const r = await api('/api/config', { method: 'PUT', body: JSON.stringify({ pages: config.pages }) });
  if (r.ok) setDirty(false, '✓ Guardado · el panel se actualiza solo');
  else {
    dirty = true;
    const el = $('#status');
    el.className = 'save-state dirty';
    el.textContent = '✗ ' + (r.errors?.join(' · ') || r.error || 'No se pudo guardar');
  }
}

async function load() {
  const w = await api('/api/widgets');
  const cfg = await api('/api/config');
  if (!w.ok || !cfg.ok) {
    $('#status').className = 'save-state dirty';
    $('#status').textContent = 'Sin acceso: abrí «Acceso y teléfono» y pegá el token admin.';
    document.querySelector('.access-box').open = true;
    return;
  }
  registry = w.widgets; templates = w.templates;
  config = cfg;
  const ai = await api('/api/ai/providers').catch(() => null);
  if (ai?.ok) aiProviders = ai.providers;
  loadAiConfig();
  const s = await api('/api/stats');
  if (s.ok) { stats = s.stats; webhooks = s.webhooks || {}; }
  setDirty(false);
  drawAll();
  loadPairing();
}

function drawAll() { drawPages(); drawPalette(); drawPreview(); drawSettings(); }

function drawPages() {
  $('#pages-list').innerHTML = config.pages.map((p, i) =>
    `<div class="page-item ${i === selPage ? 'on' : ''}" data-page="${i}" role="button" tabindex="0">
       <span class="drag-handle" data-drag-page="${i}" title="Arrastrar para ordenar" aria-label="Arrastrar página">⠿</span>
       <span class="page-item-name">${esc(p.name)}</span><span class="count">${p.widgets.length} widgets</span></div>`).join('');
  $('#pages-list').querySelectorAll('[data-page]').forEach((b) => {
    b.onclick = (e) => {
      if (e.target.closest('[data-drag-page]')) return;
      selPage = Number(b.dataset.page); selWidget = null; drawAll();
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
  $('#templates').innerHTML = templates.map((t) =>
    `<button class="template-btn" data-template="${t.id}"><b>+ ${esc(t.name)}</b><span>${esc(t.description || '')}</span></button>`).join('');
  $('#templates').querySelectorAll('[data-template]').forEach((b) => b.onclick = async () => {
    const r = await api(`/api/templates/${b.dataset.template}`);
    if (!r.ok) return;
    const existing = config.pages.findIndex((pg) => pg.name === r.page.name);
    if (existing >= 0) {
      // Nunca pisar sin aviso: reemplazar o agregar como copia.
      if (confirm(`Ya existe una página «${r.page.name}».\nAceptar: reemplazarla por la plantilla.\nCancelar: agregarla como copia.`)) {
        config.pages[existing] = r.page;
        selPage = existing;
      } else {
        r.page.name = `${r.page.name} (copia)`;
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
    : '<li class="muted">Sin acciones todavía.</li>';
}

let paletteQuery = '';
const paletteOpen = new Set(['Este dispositivo']);
function drawPalette() {
  const box = $('#palette');
  const q = paletteQuery.trim().toLowerCase();
  const matches = (w) => !q || `${w.name} ${w.description} ${w.category}`.toLowerCase().includes(q);
  const categories = [...new Set(registry.map((w) => w.category))];
  const groupsHtml = categories.map((cat) => {
    const items = registry.filter((w) => w.category === cat && matches(w));
    if (!items.length) return '';
    const open = q || paletteOpen.has(cat);
    return `<details class="palette-cat" data-cat="${esc(cat)}" ${open ? 'open' : ''}>
      <summary>${esc(cat)}<span class="count">${items.length}</span></summary>
      <div class="palette-grid">${items.map((w) =>
        `<button class="palette-btn" data-add="${w.id}"><b>${esc(w.icon || '')} ${esc(w.name)}</b><span>${esc(w.description)}</span></button>`).join('')}
      </div></details>`;
  }).join('');
  box.innerHTML = `<input class="palette-search" id="palette-search" type="search"
      placeholder="Buscar entre ${registry.length} widgets…" value="${esc(paletteQuery)}" aria-label="Buscar widgets">`
    + (groupsHtml || '<p class="palette-empty">Ningún widget coincide con la búsqueda.</p>');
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

function drawPreview() {
  const p = page();
  $('#page-name-input').value = p.name;
  $('#preview-page-name').textContent = p.name;
  $('#preview-dots').innerHTML = config.pages.map((_, i) =>
    `<i class="${i === selPage ? 'on' : ''}"></i>`).join('');
  const grid = document.createElement('div');
  grid.className = 'grid';
  for (const w of p.widgets) {
    const el = document.createElement('div');
    el.className = `widget span-${w.span || '1x1'}${w.id === selWidget ? ' selected' : ''}`;
    el.title = 'Tocá para editar';
    grid.appendChild(el);
    RENDERERS[w.type]?.mount(el, {
      id: 'preview-' + w.id, props: w.props || {}, stats, webhooks,
      mode: config.mode,
      // Preview: lecturas reales (proxy/QR), acciones bloqueadas.
      api: async (path, opts) => (path.startsWith('/api/proxy') || path.startsWith('/api/qr')
        || (path.startsWith('/api/ai/') && (!opts || !opts.method || opts.method === 'GET'))
        ? api(path, opts)
        : { ok: false, error: 'Vista previa: no ejecuta' }),
      toast: () => {},
    });
    el.dataset.widgetId = w.id;
    const handle = document.createElement('span');
    handle.className = 'drag-handle widget-drag';
    handle.textContent = '⠿';
    handle.title = 'Arrastrar para ordenar';
    handle.setAttribute('aria-label', 'Arrastrar widget');
    el.appendChild(handle);
    el.onclick = (e) => {
      if (e.target.closest('.widget-drag')) return;
      selWidget = w.id; drawPreview(); drawSettings();
    };
    attachDrag(handle, () => [...grid.querySelectorAll('.widget[data-widget-id]')], (from, to) => {
      page().widgets = moveItem(page().widgets, from, to);
      selWidget = w.id;
      setDirty(true); drawPreview(); drawSettings();
    });
  }
  if (!p.widgets.length) {
    grid.innerHTML = '<div class="widget span-2x1"><div class="sub">Página vacía. Agregá widgets desde la paleta.</div></div>';
  }
  $('#preview').replaceChildren(grid);
}

function drawSettings() {
  const box = $('#widget-settings');
  const w = widget();
  if (!w) { box.innerHTML = '<p class="muted small">Ninguno. Tocá uno en la vista previa.</p>'; return; }
  const def = registry.find((r) => r.id === w.type) || { name: w.type, props: [] };
  const wi = page().widgets.indexOf(w);
  const propFields = (def.props || []).map((p) => {
    if (p.type === 'action') {
      return `<label class="field">${esc(p.label)}
        <select data-prop="${p.key}"><option value="">— elegir —</option>
        ${config.actions.map((a) => `<option value="${esc(a.id)}" ${w.props?.[p.key] === a.id ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}
        </select></label>`;
    }
    if (p.type === 'ai-provider') {
      const current = w.props?.[p.key] ?? p.default ?? 'principal';
      const opts = aiProviders.length ? aiProviders : [{ id: 'principal', name: 'Principal', configured: false }];
      return `<label class="field">${esc(p.label)}
        <select data-prop="${p.key}">
        ${opts.map((a) => `<option value="${esc(a.id)}" ${current === a.id ? 'selected' : ''}>${esc(a.name)}${a.configured ? '' : ' (sin clave)'}</option>`).join('')}
        </select></label>`;
    }
    if (p.type === 'textarea') {
      return `<label class="field">${esc(p.label)}
        <textarea data-prop="${p.key}" rows="2">${esc(w.props?.[p.key] ?? p.default ?? '')}</textarea></label>`;
    }
    return `<label class="field">${esc(p.label)}
      <input data-prop="${p.key}" ${p.type === 'number' ? 'inputmode="decimal"' : ''}
        value="${esc(w.props?.[p.key] ?? p.default ?? '')}" placeholder="${p.type === 'url' ? 'https://…' : ''}"></label>`;
  }).join('');
  box.innerHTML = `
    <p style="margin:0 0 .7rem"><strong>${esc(def.name)}</strong>
      <span class="muted small">· posición ${wi + 1} de ${page().widgets.length}</span></p>
    <div class="field">Tamaño
      <div class="span-picker">${['1x1', '2x1', '1x2', '2x2'].map((s) =>
        `<button data-span="${s}" class="${(w.span || '1x1') === s ? 'on' : ''}">${s}</button>`).join('')}
      </div></div>
    ${propFields}
    <div class="settings-actions">
      <button data-up ${wi === 0 ? 'disabled' : ''}>↑ Antes</button>
      <button data-down ${wi === page().widgets.length - 1 ? 'disabled' : ''}>↓ Después</button>
      <button data-del class="danger-ghost">Quitar</button>
    </div>`;
  box.querySelectorAll('[data-span]').forEach((b) => b.onclick = () => {
    w.span = b.dataset.span; setDirty(true); drawPreview(); drawSettings();
  });
  box.querySelectorAll('[data-prop]').forEach((input) => input.oninput = () => {
    w.props = w.props || {};
    w.props[input.dataset.prop] = input.value;
    setDirty(true); drawPreview();
  });
  box.querySelector('[data-up]').onclick = () => {
    [page().widgets[wi - 1], page().widgets[wi]] = [page().widgets[wi], page().widgets[wi - 1]];
    setDirty(true); drawAll();
  };
  box.querySelector('[data-down]').onclick = () => {
    [page().widgets[wi + 1], page().widgets[wi]] = [page().widgets[wi], page().widgets[wi + 1]];
    setDirty(true); drawAll();
  };
  box.querySelector('[data-del]').onclick = () => {
    page().widgets.splice(wi, 1); selWidget = null; setDirty(true); drawAll();
  };
}

const KIND_LABEL = { lan: 'Wi-Fi', tailscale: 'Tailscale', local: 'Esta PC', public: 'Pública', other: 'Red', 'link-local': 'Red local' };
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
    `<li><span class="kind-tag">${esc(KIND_LABEL[u.kind] || u.kind)}</span> <code>${esc(u.url)}</code></li>`).join('');
  $('#pairing-info').innerHTML =
    (r.qrSvg ? `<div class="qr-box">${r.qrSvg}</div>
      <p class="muted small center">Escaneá con la cámara del teléfono o desde la app Deck KNJ.</p>` : '')
    + `Código para emparejar (un solo uso):<br><span class="code-big">${esc(r.code)}</span>`
    + (urls ? `<ul class="plain-list conn-list">${urls}</ul>` : '')
    + (r.mdns ? `<p class="muted small">Descubrimiento mDNS activo: <code>${esc(r.mdns.service)}</code></p>` : '')
    + `<div id="adb-info" class="muted small">USB: revisando adb…</div>`;
  loadAdb();
  const d = await api('/api/devices');
  $('#devices').innerHTML = d.ok && d.devices.length
    ? d.devices.map((dev) => `<li>${esc(dev.name)} <span class="muted small">desde ${esc(dev.createdAt.slice(0, 10))}</span>
        <button data-revoke="${esc(dev.id)}">Revocar</button></li>`).join('')
    : '<li class="muted">Ningún teléfono emparejado todavía.</li>';
  $('#devices').querySelectorAll('[data-revoke]').forEach((b) => b.onclick = async () => {
    await api(`/api/devices/${b.dataset.revoke}`, { method: 'DELETE' });
    loadPairing();
  });
}

$('#page-name-input').oninput = (e) => {
  page().name = e.target.value;
  setDirty(true);
  $('#preview-page-name').textContent = e.target.value;
};
$('#del-page').onclick = () => {
  if (config.pages.length <= 1) return alert('Tiene que quedar al menos una página.');
  if (!confirm(`¿Borrar la página «${page().name}»?`)) return;
  config.pages.splice(selPage, 1);
  selPage = Math.max(0, selPage - 1); selWidget = null;
  setDirty(true); drawAll();
};
$('#add-page').onclick = () => {
  config.pages.push({ name: 'Nueva página', widgets: [] });
  selPage = config.pages.length - 1; selWidget = null;
  setDirty(true); drawAll();
};
$('#save').onclick = saveConfig;
async function loadAdb() {
  const box = $('#adb-info');
  if (!box) return;
  const r = await api('/api/connection');
  if (!r.ok) { box.textContent = ''; return; }
  if (r.mode === 'public') { box.textContent = 'USB/adb: solo en el agente local de tu PC.'; return; }
  if (!r.adb.present) {
    box.innerHTML = 'USB: adb no está instalado en esta PC. Instalá Android platform-tools para conectar por cable sin Wi-Fi.';
    return;
  }
  const ready = r.adb.devices.filter((d) => d.state === 'device');
  box.innerHTML = ready.length
    ? `USB: ${ready.length} teléfono(s) listo(s). <button id="adb-reverse-btn">Activar USB (adb reverse)</button>`
    : 'USB: adb está, pero ningún teléfono listo. Conectá el cable, activá depuración USB y aceptá la huella.';
  const btn = $('#adb-reverse-btn');
  if (btn) btn.onclick = async () => {
    btn.disabled = true; btn.textContent = 'Activando…';
    const res = await api('/api/connection/adb-reverse', { method: 'POST' });
    box.innerHTML = res.ok
      ? `✓ USB activo: en el teléfono abrí <code>${esc(res.url)}</code> (o la app Deck KNJ con esa URL).`
      : `✗ ${esc(res.error || 'No se pudo')}`;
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
}
window.addEventListener('resize', fitPhone);
$('#orient-portrait').onclick = () => applyOrientation('portrait');
$('#orient-landscape').onclick = () => applyOrientation('landscape');
applyOrientation(new URLSearchParams(location.search).get('orient')
  || localStorage.getItem('deck-preview-orientation'));
const tickStatus = () => {
  $('#status-time').textContent = new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
};
tickStatus();
setInterval(tickStatus, 20000);
fitPhone();
requestAnimationFrame(fitPhone);
if (new URLSearchParams(location.search).has('dragdemo')) {
  document.querySelector('.access-box').open = true;
  const check = setInterval(() => {
    const widgets = document.querySelectorAll('#preview .widget[data-widget-id]');
    if (widgets.length > 2) {
      widgets[1].classList.add('dragging');
      widgets[2].classList.add('drop-before');
      clearInterval(check);
    }
  }, 300);
}

load();

// Configuración IA: solo admin ve qué variables cargar. Nunca claves.
async function loadAiConfig() {
  const box = $('#ai-config-info');
  if (!box) return;
  const r = await api('/api/ai/config-info').catch(() => null);
  if (!r?.ok) {
    box.innerHTML = 'Sin acceso admin: pegá el token admin en «Acceso y teléfono» para ver la configuración de IA.';
    return;
  }
  const prov = r.providers.length
    ? r.providers.map((a) => `<li><b>${esc(a.name)}</b> · ${esc(a.host)} · modelo ${esc(a.model || 'sin cargar')} · ${a.configured ? '✓ clave cargada en el agente' : '✗ sin clave configurada'}</li>`).join('')
    : '<li>Sin proveedores todavía: cargá las variables de abajo en Coolify o en el entorno del agente y redeployá/reiniciá.</li>';
  box.innerHTML = `<ul class="plain-list">${prov}</ul>
    <p class="muted small">La clave vive solo en el agente: nunca en el panel ni en GitHub.</p>
    <ul class="plain-list">${r.envVars.map((v) => `<li><code>${esc(v.name)}</code><br><span class="muted small">${esc(v.description)}</span></li>`).join('')}</ul>`;
}
