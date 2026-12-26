import { RENDERERS } from './widgets.js';

const $ = (s) => document.querySelector(s);
let token = localStorage.getItem('deck-token');
let updaters = [];
let stats = null, webhooks = {};

async function api(path, opts = {}) {
  try {
    const res = await fetch(path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Sin conexión con el agente' };
  }
}

function toast(msg) {
  const el = $('#conn');
  el.textContent = msg;
  setTimeout(() => setConn(), 2500);
}
function setConn() {
  const el = $('#conn');
  el.textContent = stats ? '● conectado' : '○ sin conexión';
  el.className = stats ? 'ok' : 'bad';
}

async function loadPanel() {
  const cfg = await api('/api/config');
  if (!cfg.ok) { showPairing(); return; }
  $('#pairing').hidden = true;
  $('#panel').hidden = false;
  const pagesEl = $('#pages');
  pagesEl.innerHTML = '';
  updaters = [];
  for (const page of cfg.pages) {
    const section = document.createElement('section');
    section.className = 'page';
    section.innerHTML = `<h2>${page.name.replace(/[<>&]/g, '')}</h2><div class="grid"></div>`;
    const grid = section.querySelector('.grid');
    for (const w of page.widgets) {
      const el = document.createElement('div');
      el.className = `widget span-${w.span || '1x1'}`;
      grid.appendChild(el);
      const renderer = RENDERERS[w.type];
      if (!renderer) { el.innerHTML = `<h3>${w.type}</h3><div class="sub">Widget desconocido</div>`; continue; }
      const update = renderer.mount(el, { id: w.id, props: w.props || {}, stats, webhooks, api, toast });
      if (typeof update === 'function') updaters.push(update);
    }
    pagesEl.appendChild(section);
  }
  drawDots(cfg.pages.length);
  refreshStats();
}

function drawDots(n) {
  const dots = $('#dots');
  dots.innerHTML = Array.from({ length: n }, (_, i) => `<i data-i="${i}"></i>`).join('');
  const pagesEl = $('#pages');
  const mark = () => {
    const i = Math.round(pagesEl.scrollLeft / pagesEl.clientWidth);
    dots.querySelectorAll('i').forEach((d, j) => d.classList.toggle('on', i === j));
  };
  pagesEl.onscroll = mark;
  mark();
}

async function refreshStats() {
  const r = await api('/api/stats');
  if (r.ok) {
    stats = r.stats;
    webhooks = r.webhooks || {};
    for (const u of updaters) { try { u({ stats, webhooks }); } catch { /* widget aislado */ } }
  } else if (r.error?.includes('pairing')) {
    localStorage.removeItem('deck-token');
    token = null;
    showPairing('El token ya no es válido. Emparejá de nuevo.');
    return;
  } else {
    stats = null;
  }
  setConn();
}

function showPairing(msg = '') {
  $('#panel').hidden = true;
  $('#pairing').hidden = false;
  $('#pair-error').textContent = msg;
}

$('#pair-btn').onclick = async () => {
  const code = $('#pair-code').value.trim();
  const name = $('#pair-name').value.trim() || 'Teléfono';
  const r = await api('/api/pair', { method: 'POST', body: JSON.stringify({ code, name }) });
  if (!r.ok) { $('#pair-error').textContent = r.error || 'No se pudo emparejar'; return; }
  token = r.token;
  localStorage.setItem('deck-token', token);
  loadPanel();
};

$('#fullscreen-btn').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
};
$('#reload-btn').onclick = () => loadPanel();

// Mantener la pantalla encendida mientras el panel está abierto.
async function wakeLock() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* no soportado */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) wakeLock(); });
wakeLock();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

if (token) loadPanel(); else showPairing();
setInterval(() => { if (token && !document.hidden) refreshStats(); }, 2000);
