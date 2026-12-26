import { RENDERERS } from './widgets.js';

// Editor visual de Deck KNJ. Funciona desde localhost sin token (modo
// local), o con el token admin (modo público/Coolify: DECK_ADMIN_TOKEN).
// El token se guarda en este navegador.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let adminToken = localStorage.getItem('deck-admin-token');
let registry = [], templates = [], config = null, stats = null, webhooks = {};

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}) },
  });
  return res.json();
}
const uid = () => 'w' + Math.random().toString(36).slice(2, 10);

async function load() {
  const w = await api('/api/widgets');
  const cfg = await api('/api/config');
  if (!w.ok || !cfg.ok) {
    $('#status').textContent = 'Sin acceso: pegá el token admin (en Coolify es el valor de DECK_ADMIN_TOKEN) o abrí el editor desde la PC en modo local.';
    return;
  }
  registry = w.widgets; templates = w.templates;
  config = cfg;
  const s = await api('/api/stats');
  if (s.ok) { stats = s.stats; webhooks = s.webhooks || {}; }
  drawAll();
  loadPairing();
}

function drawAll() { drawPages(); drawPreview(); }

function drawPages() {
  const wrap = $('#pages-edit');
  wrap.innerHTML = '';
  config.pages.forEach((page, pi) => {
    const box = document.createElement('div');
    box.className = 'page-edit';
    box.innerHTML = `
      <div class="row">
        <input class="grow" value="${esc(page.name)}" data-page-name aria-label="Nombre de página">
        <button data-del-page>Borrar página</button>
      </div>
      <div data-widgets></div>
      <div class="row">
        <select data-new-widget>${registry.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
        <button data-add-widget>+ Agregar widget</button>
      </div>`;
    box.querySelector('[data-page-name]').oninput = (e) => { page.name = e.target.value; drawPreview(); };
    box.querySelector('[data-del-page]').onclick = () => {
      if (config.pages.length <= 1) return alert('Tiene que quedar al menos una página.');
      config.pages.splice(pi, 1); drawAll();
    };
    box.querySelector('[data-add-widget]').onclick = () => {
      const type = box.querySelector('[data-new-widget]').value;
      page.widgets.push({ id: uid(), type, span: '1x1', props: {} });
      drawAll();
    };
    const list = box.querySelector('[data-widgets]');
    page.widgets.forEach((w, wi) => list.appendChild(widgetEditor(page, w, wi)));
    wrap.appendChild(box);
  });
  $('#templates').innerHTML = templates.map((t) =>
    `<button data-template="${t}">+ Plantilla ${esc(t)}</button>`).join(' ');
  $('#templates').querySelectorAll('[data-template]').forEach((b) => b.onclick = async () => {
    const r = await api(`/api/templates/${b.dataset.template}`);
    if (r.ok) { config.pages.push(r.page); drawAll(); }
  });
  $('#actions-list').innerHTML = config.actions.length
    ? config.actions.map((a) => `<li><code>${esc(a.id)}</code> — ${esc(a.label)}</li>`).join('')
    : '<li class="muted">Sin acciones. Agregalas en data/config.json (allowlist).</li>';
}

function widgetEditor(page, w, wi) {
  const def = registry.find((r) => r.id === w.type) || { name: w.type, props: [] };
  const el = document.createElement('div');
  el.className = 'widget-edit';
  const propInputs = (def.props || []).map((p) => {
    if (p.type === 'action') {
      return `<label>${esc(p.label)} <select data-prop="${p.key}">
        <option value="">— elegir —</option>
        ${config.actions.map((a) => `<option value="${esc(a.id)}" ${w.props?.[p.key] === a.id ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}
      </select></label>`;
    }
    return `<label>${esc(p.label)} <input data-prop="${p.key}" value="${esc(w.props?.[p.key] || '')}"></label>`;
  }).join('');
  el.innerHTML = `
    <strong class="grow">${esc(def.name)}</strong>
    <label>Tamaño <select data-span>${['1x1', '2x1', '1x2', '2x2'].map((s) =>
      `<option ${w.span === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    ${propInputs}
    <button data-up aria-label="Subir">↑</button>
    <button data-down aria-label="Bajar">↓</button>
    <button data-del>Quitar</button>`;
  el.querySelector('[data-span]').onchange = (e) => { w.span = e.target.value; drawPreview(); };
  el.querySelectorAll('[data-prop]').forEach((input) => input.oninput = () => {
    w.props = w.props || {};
    w.props[input.dataset.prop] = input.value;
    drawPreview();
  });
  el.querySelector('[data-up]').onclick = () => {
    if (wi > 0) { [page.widgets[wi - 1], page.widgets[wi]] = [page.widgets[wi], page.widgets[wi - 1]]; drawAll(); }
  };
  el.querySelector('[data-down]').onclick = () => {
    if (wi < page.widgets.length - 1) { [page.widgets[wi + 1], page.widgets[wi]] = [page.widgets[wi], page.widgets[wi + 1]]; drawAll(); }
  };
  el.querySelector('[data-del]').onclick = () => { page.widgets.splice(wi, 1); drawAll(); };
  return el;
}

function drawPreview() {
  const wrap = $('#preview');
  wrap.innerHTML = config.pages.map((page) =>
    `<h3>${esc(page.name)}</h3><div class="grid" data-grid></div>`).join('');
  config.pages.forEach((page, pi) => {
    const grid = wrap.querySelectorAll('[data-grid]')[pi];
    for (const w of page.widgets) {
      const el = document.createElement('div');
      el.className = `widget span-${w.span || '1x1'}`;
      grid.appendChild(el);
      RENDERERS[w.type]?.mount(el, {
        id: 'preview-' + w.id, props: w.props || {}, stats, webhooks,
        api: async () => ({ ok: false, error: 'Vista previa: no ejecuta' }),
        toast: () => {},
      });
    }
  });
}

async function loadPairing() {
  const r = await api('/api/pairing');
  if (!r.ok) { $('#pairing-info').textContent = r.error; return; }
  $('#pairing-info').innerHTML =
    `Código de pairing (un solo uso): <span class="code-big">${esc(r.code)}</span><br>` +
    (r.urls?.length
      ? `Abrí en el teléfono: ${r.urls.map((u) => `<code>${esc(u)}</code>`).join(' · ')}`
      : 'Abrí en el teléfono la URL pública de Deck KNJ.');
  const d = await api('/api/devices');
  $('#devices').innerHTML = d.ok && d.devices.length
    ? d.devices.map((dev) => `<li>${esc(dev.name)} <span class="muted">(desde ${esc(dev.createdAt.slice(0, 10))})</span>
        <button data-revoke="${esc(dev.id)}">Revocar</button></li>`).join('')
    : '<li class="muted">Ningún teléfono emparejado todavía.</li>';
  $('#devices').querySelectorAll('[data-revoke]').forEach((b) => b.onclick = async () => {
    await api(`/api/devices/${b.dataset.revoke}`, { method: 'DELETE' });
    loadPairing();
  });
}

$('#add-page').onclick = () => { config.pages.push({ name: 'Nueva página', widgets: [] }); drawAll(); };
$('#save').onclick = async () => {
  const r = await api('/api/config', { method: 'PUT', body: JSON.stringify({ pages: config.pages }) });
  $('#status').textContent = r.ok ? '✓ Guardado. El panel lo toma al recargar (botón ⟳).'
    : '✗ ' + (r.errors?.join(' · ') || r.error || 'No se pudo guardar');
};
$('#regen-code').onclick = async () => { await api('/api/pairing/regenerate', { method: 'POST' }); loadPairing(); };
$('#admin-token-btn').onclick = () => {
  adminToken = $('#admin-token').value.trim() || null;
  if (adminToken) localStorage.setItem('deck-admin-token', adminToken);
  load();
};

load();
