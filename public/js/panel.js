import { RENDERERS } from './widgets.js?v=0.4.0';

const $ = (s) => document.querySelector(s);
let token = localStorage.getItem('deck-token');
let updaters = [];
let stats = null, webhooks = {}, mode = 'local';
let pageNames = [];

async function api(path, opts = {}) {
  try {
    const res = await fetch(path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Sin conexión' };
  }
}

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}
function setConn() {
  const el = $('#conn');
  el.className = stats ? 'ok' : 'bad';
  el.querySelector('span').textContent = stats ? 'conectado' : 'sin conexión';
}

function showPanel() {
  // Explícito además de [hidden]: aunque un CSS viejo cacheado pise el
  // atributo hidden, la pantalla de pairing se va sí o sí.
  const pairing = $('#pairing'), panel = $('#panel');
  pairing.hidden = true; pairing.style.display = 'none';
  panel.hidden = false; panel.style.display = 'flex';
}

async function loadPanel(fromPairing = false) {
  const cfg = await api('/api/config');
  mode = cfg.mode || mode;
  if (!cfg.ok) {
    showPairing(fromPairing
      ? `Emparejado, pero no pude cargar el panel: ${cfg.error || 'error desconocido'}. Tocá Emparejar de nuevo o recargá.`
      : '');
    return;
  }
  showPanel();
  for (const u of updaters) u.stop?.();
  updaters = [];
  pageNames = cfg.pages.map((p) => p.name);
  const pagesEl = $('#pages');
  pagesEl.innerHTML = '';
  for (const page of cfg.pages) {
    const section = document.createElement('section');
    section.className = 'page';
    section.setAttribute('aria-label', page.name);
    const grid = document.createElement('div');
    grid.className = 'grid';
    section.appendChild(grid);
    for (const w of page.widgets) {
      const el = document.createElement('div');
      el.className = `widget span-${w.span || '1x1'}`;
      grid.appendChild(el);
      const renderer = RENDERERS[w.type];
      if (!renderer) { el.innerHTML = `<div class="w-head"><h3>${w.type}</h3></div><div class="sub">Widget desconocido</div>`; continue; }
      const update = renderer.mount(el, { id: w.id, props: w.props || {}, stats, webhooks, api, toast, mode });
      if (typeof update === 'function') updaters.push(update);
    }
    pagesEl.appendChild(section);
  }
  drawDots(cfg.pages.length);
  refreshStats();
}

function drawDots(n) {
  const dots = $('#dots');
  dots.innerHTML = Array.from({ length: n }, (_, i) => `<i data-i="${i}" title="${pageNames[i] || ''}"></i>`).join('');
  const pagesEl = $('#pages');
  const mark = () => {
    const i = Math.min(n - 1, Math.max(0, Math.round(pagesEl.scrollLeft / pagesEl.clientWidth)));
    dots.querySelectorAll('i').forEach((d, j) => d.classList.toggle('on', i === j));
    $('#page-name').textContent = pageNames[i] || '';
  };
  pagesEl.onscroll = mark;
  dots.querySelectorAll('i').forEach((d) => d.onclick = () =>
    pagesEl.scrollTo({ left: Number(d.dataset.i) * pagesEl.clientWidth, behavior: 'smooth' }));
  mark();
}

async function refreshStats() {
  const r = await api('/api/stats');
  if (r.ok) {
    stats = r.stats;
    webhooks = r.webhooks || {};
    for (const u of updaters) { try { u({ stats, webhooks, mode }); } catch { /* widget aislado */ } }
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
  const pairing = $('#pairing'), panel = $('#panel');
  panel.hidden = true; panel.style.display = 'none';
  pairing.hidden = false; pairing.style.display = 'flex';
  $('#pair-error').textContent = msg;
}

$('#pair-btn').onclick = async () => {
  const code = $('#pair-code').value.trim();
  const name = $('#pair-name').value.trim() || 'Teléfono';
  if (!code) { $('#pair-error').textContent = 'Ingresá el código.'; return; }
  const btn = $('#pair-btn');
  btn.disabled = true; btn.textContent = 'Emparejando…';
  const r = await api('/api/pair', { method: 'POST', body: JSON.stringify({ code, name }) });
  btn.disabled = false; btn.textContent = 'Emparejar';
  if (!r.ok) { $('#pair-error').textContent = r.error || 'No se pudo emparejar'; return; }
  token = r.token;
  localStorage.setItem('deck-token', token);
  showPanel();
  loadPanel(true);
};
$('#pair-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#pair-btn').click(); });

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

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    reg.update().catch(() => {});
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw?.addEventListener('statechange', () => {
        // Versión nueva instalada y ya había una controlando: recargar una
        // sola vez para salir de assets viejos cacheados.
        if (sw.state === 'installed' && navigator.serviceWorker.controller
            && !sessionStorage.getItem('deck-sw-reloaded')) {
          sessionStorage.setItem('deck-sw-reloaded', '1');
          location.reload();
        }
      });
    });
  }).catch(() => {});
}

if (token) loadPanel(); else showPairing();
setInterval(() => { if (token && !document.hidden) refreshStats(); }, 2000);
