import { RENDERERS } from './widgets.js?v=0.4.0';

// Editor visual de Deck KNJ: páginas a la izquierda, vista previa tipo
// teléfono en el centro, paleta y ajustes a la derecha.
// Funciona desde localhost sin token, o con token admin (Coolify).
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let adminToken = localStorage.getItem('deck-admin-token');
let registry = [], templates = [], config = null, stats = null, webhooks = {};
let selPage = 0, selWidget = null, dirty = false;

const GROUPS = [
  ['Este dispositivo', ['clock', 'battery', 'connection', 'device-memory', 'storage', 'screen', 'device-system']],
  ['Servidor / esta PC', ['cpu', 'ram', 'disk', 'network', 'system', 'processes']],
  ['Productividad', ['notes', 'checklist', 'pomodoro', 'text']],
  ['Control', ['shortcut', 'action', 'media', 'webhook']],
];
const TEMPLATE_NAMES = { inicio: 'Inicio', sistema: 'Este dispositivo', servidor: 'Servidor', control: 'Control', productividad: 'Productividad' };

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

function setDirty(v, msg) {
  dirty = v;
  const el = $('#status');
  el.className = 'save-state' + (v ? ' dirty' : ' saved');
  el.textContent = msg || (v ? '● Cambios sin guardar' : '✓ Guardado');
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
  const s = await api('/api/stats');
  if (s.ok) { stats = s.stats; webhooks = s.webhooks || {}; }
  setDirty(false);
  drawAll();
  loadPairing();
}

function drawAll() { drawPages(); drawPalette(); drawPreview(); drawSettings(); }

function drawPages() {
  $('#pages-list').innerHTML = config.pages.map((p, i) =>
    `<button class="page-item ${i === selPage ? 'on' : ''}" data-page="${i}">
       ${esc(p.name)}<span class="count">${p.widgets.length} widgets</span></button>`).join('');
  $('#pages-list').querySelectorAll('[data-page]').forEach((b) => b.onclick = () => {
    selPage = Number(b.dataset.page); selWidget = null; drawAll();
  });
  $('#templates').innerHTML = templates.map((t) =>
    `<button data-template="${t}">+ ${esc(TEMPLATE_NAMES[t] || t)}</button>`).join('');
  $('#templates').querySelectorAll('[data-template]').forEach((b) => b.onclick = async () => {
    const r = await api(`/api/templates/${b.dataset.template}`);
    if (r.ok) { config.pages.push(r.page); selPage = config.pages.length - 1; selWidget = null; setDirty(true); drawAll(); }
  });
  $('#actions-list').innerHTML = config.actions.length
    ? config.actions.map((a) => `<li><code>${esc(a.id)}</code> — ${esc(a.label)}</li>`).join('')
    : '<li class="muted">Sin acciones todavía.</li>';
}

function drawPalette() {
  const byId = Object.fromEntries(registry.map((w) => [w.id, w]));
  const grouped = new Set(GROUPS.flatMap(([, ids]) => ids));
  const rest = registry.filter((w) => !grouped.has(w.id)).map((w) => w.id);
  const groups = rest.length ? [...GROUPS, ['Otros', rest]] : GROUPS;
  $('#palette').innerHTML = groups.map(([name, ids]) => `
    <div class="palette-group"><h3>${name}</h3><div class="palette-grid">
      ${ids.filter((id) => byId[id]).map((id) =>
        `<button class="palette-btn" data-add="${id}"><b>${esc(byId[id].name)}</b><span>${esc(byId[id].description)}</span></button>`).join('')}
    </div></div>`).join('');
  $('#palette').querySelectorAll('[data-add]').forEach((b) => b.onclick = () => {
    const w = { id: uid(), type: b.dataset.add, span: '1x1', props: {} };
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
      mode: config.mode, api: async () => ({ ok: false, error: 'Vista previa: no ejecuta' }),
      toast: () => {},
    });
    el.onclick = () => { selWidget = w.id; drawPreview(); drawSettings(); };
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
    return `<label class="field">${esc(p.label)}
      <input data-prop="${p.key}" value="${esc(w.props?.[p.key] || '')}" placeholder="${p.type === 'url' ? 'https://…' : ''}"></label>`;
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

async function loadPairing() {
  const r = await api('/api/pairing');
  if (!r.ok) { $('#pairing-info').textContent = r.error; return; }
  $('#pairing-info').innerHTML =
    `Código para emparejar (un solo uso):<br><span class="code-big">${esc(r.code)}</span>`;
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
  drawPages();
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
$('#save').onclick = async () => {
  const r = await api('/api/config', { method: 'PUT', body: JSON.stringify({ pages: config.pages }) });
  if (r.ok) setDirty(false, '✓ Guardado. En el teléfono tocá ⟳.');
  else { $('#status').className = 'save-state dirty'; $('#status').textContent = '✗ ' + (r.errors?.join(' · ') || r.error || 'No se pudo guardar'); }
};
$('#regen-code').onclick = async () => { await api('/api/pairing/regenerate', { method: 'POST' }); loadPairing(); };
$('#admin-token-btn').onclick = () => {
  adminToken = $('#admin-token').value.trim() || null;
  if (adminToken) localStorage.setItem('deck-admin-token', adminToken);
  load();
};
window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

// Orientación de la vista previa (persistida) + hora real en la barra de estado.
function applyOrientation(o) {
  const orient = o === 'landscape' ? 'landscape' : 'portrait';
  $('#phone-frame').dataset.orientation = orient;
  $('#orient-portrait').setAttribute('aria-pressed', String(orient === 'portrait'));
  $('#orient-landscape').setAttribute('aria-pressed', String(orient === 'landscape'));
  localStorage.setItem('deck-preview-orientation', orient);
}
$('#orient-portrait').onclick = () => applyOrientation('portrait');
$('#orient-landscape').onclick = () => applyOrientation('landscape');
applyOrientation(new URLSearchParams(location.search).get('orient')
  || localStorage.getItem('deck-preview-orientation'));
const tickStatus = () => {
  $('#status-time').textContent = new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
};
tickStatus();
setInterval(tickStatus, 20000);

load();
