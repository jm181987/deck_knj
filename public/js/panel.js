import { RENDERERS, clearOtherOwnersStorage } from './widgets.js?v=0.27.0';
import { applyGrid, applySpan, gridFor, paginateWidgets, panelGridBox,
  readableRows } from './grid.js?v=0.27.0';
import { applyAppearance, applyI18n, getLang, initUpdateBanner, initVersionBadge,
  mountLangSelector, t } from './i18n.js?v=0.27.0';

const $ = (s) => document.querySelector(s);
let token = localStorage.getItem('deck-token');
let updaters = [];
let stats = null, webhooks = {}, statsHistory = null, mode = 'local';
let pageNames = [];
let displayPages = []; // páginas reales expandidas en pantallas legibles
let configVersion = null;
let lastCfg = null;
// Layout de ESTE teléfono según /api/config: 'shared' o 'device:<id>'.
let myLayout = null, myDeviceId = localStorage.getItem('deck-device-id') || null;
let myProfile = null;
let liveState = 'offline'; // offline | connecting | live
const widgetCache = new Map(); // id -> { el, update, signature }

async function api(path, opts = {}) {
  try {
    const res = await fetch(path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    return await res.json();
  } catch {
    return { ok: false, error: t('Sin conexión') };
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
  const online = navigator.onLine !== false;
  const ok = Boolean(stats) && online;
  el.className = ok ? 'ok' : 'bad';
  el.querySelector('span').textContent = !online
    ? t('Sin internet')
    : stats
      ? (liveState === 'live' ? t('conectado') : t('conectado · reconectando…'))
      : t('Sin conexión');
  document.body.classList.toggle('offline', !ok);
}

function showPanel() {
  // Explícito además de [hidden]: aunque un CSS viejo cacheado pise el
  // atributo hidden, la pantalla de pairing se va sí o sí.
  const pairing = $('#pairing'), panel = $('#panel');
  pairing.hidden = true; pairing.style.display = 'none';
  panel.hidden = false; panel.style.display = 'flex';
}

// v0.18.0: todo entra en pantalla sin scroll. Cada grilla se ajusta a
// su caja real (alto ya descontados topbar, puntos, banner y safe
// areas) y se reajusta si la caja cambia: giro, banner de update,
// barra del navegador móvil, pantalla completa.
function fitAllGrids() {
  if (!lastCfg) return;
  // Si el nuevo tamaño cambia cuántas pantallas legibles hacen falta
  // (giro, ventana), re-expandir páginas en vez de miniaturizar.
  const orientNow = window.matchMedia('(orientation: landscape)').matches
    ? 'landscape' : 'portrait';
  const boxNow = panelGridBox({ width: window.innerWidth, height: window.innerHeight });
  const needed = lastCfg.pages.reduce((n, page) => n
    + paginateWidgets(page.widgets || [], gridFor(page, orientNow).cols,
      readableRows(boxNow.height)).length, 0);
  if (displayPages.length && needed !== displayPages.length) {
    loadPanel(false, lastCfg);
    return;
  }
  const orientation = window.matchMedia('(orientation: landscape)').matches
    ? 'landscape' : 'portrait';
  document.querySelectorAll('#pages .page').forEach((section, i) => {
    const grid = section.querySelector('.grid');
    const page = displayPages[i] || lastCfg.pages[i];
    if (grid && page) applyGrid(grid, page, orientation);
  });
}
let fitQueued = false;
function queueFit() {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => { fitQueued = false; fitAllGrids(); });
}

async function loadPanel(fromPairing = false, providedCfg = null) {
  const cfg = providedCfg || await api('/api/config');
  mode = cfg.mode || mode;
  if (!cfg.ok) {
    showPairing(fromPairing
      ? t('Emparejado, pero no pude cargar el panel: {error}. Tocá Emparejar de nuevo o recargá.',
        { error: cfg.error || t('error desconocido') })
      : '');
    return;
  }
  lastCfg = cfg;
  myLayout = cfg.layout || myLayout;
  myDeviceId = cfg.deviceId || myDeviceId;
  myProfile = cfg.profile || myProfile;
  document.body.classList.toggle('demo-mode', Boolean(cfg.demo));
  const demoBanner = document.querySelector('#demo-banner');
  if (demoBanner) demoBanner.hidden = !cfg.demo;
  if (myDeviceId) localStorage.setItem('deck-device-id', myDeviceId);
  // Apariencia global en :root; página y widget pisan con la suya.
  applyAppearance(document.documentElement, cfg.appearance);
  const pagesEl = $('#pages');
  const keepPage = pagesEl.clientWidth
    ? Math.round(pagesEl.scrollLeft / pagesEl.clientWidth) : 0;
  configVersion = cfg.version ?? configVersion;
  showPanel();
  // v0.23.0 legibilidad: si una página no entra legible en esta
  // pantalla, se parte en pantallas internas (mismo orden, swipe
  // entre partes) en vez de achicar la fuente hasta no leerse.
  const orientation = window.matchMedia('(orientation: landscape)').matches
    ? 'landscape' : 'portrait';
  const box = panelGridBox({ width: window.innerWidth, height: window.innerHeight });
  const maxRows = readableRows(box.height);
  displayPages = [];
  for (const page of cfg.pages) {
    const { cols } = gridFor(page, orientation);
    const parts = paginateWidgets(page.widgets || [], cols, maxRows);
    parts.forEach((widgets, i) => {
      displayPages.push({
        ...page, widgets,
        name: parts.length > 1 ? `${page.name} · ${i + 1}/${parts.length}` : page.name,
        sourceName: page.name, part: i + 1, parts: parts.length,
      });
    });
  }
  pageNames = displayPages.map((p) => p.name);
  const seen = new Set();
  const sections = [];
  for (const page of displayPages) {
    const section = document.createElement('section');
    section.className = 'page';
    section.setAttribute('aria-label', page.name);
    applyAppearance(section, page.appearance);
    const grid = document.createElement('div');
    grid.className = 'grid';
    const cols = applyGrid(grid, page, orientation);
    section.appendChild(grid);
    for (const w of page.widgets) {
      seen.add(w.id);
      const signature = `${w.type}|${getLang()}|${JSON.stringify(w.props || {})}`;
      let entry = widgetCache.get(w.id);
      if (entry && entry.signature !== signature) {
        entry.update?.stop?.();
        widgetCache.delete(w.id);
        entry = null;
      }
      if (!entry) {
        const el = document.createElement('div');
        const renderer = RENDERERS[w.type]
          || (w.type.startsWith('addon:') ? RENDERERS['addon-widget'] : null);
        let update = null;
        if (!renderer) {
          el.innerHTML = `<div class="w-head"><h3>${w.type}</h3></div><div class="sub">${t('Widget desconocido')}</div>`;
        } else {
          const mounted = renderer.mount(el, { id: w.id, type: w.type, deviceId: myDeviceId, profile: myProfile, props: w.props || {}, stats, webhooks, history: statsHistory, api, toast, mode });
          if (typeof mounted === 'function') update = mounted;
        }
        entry = { el, update, signature };
        widgetCache.set(w.id, entry);
      }
      // Reusar el elemento montado preserva estado local: notas, tareas,
      // pomodoro en marcha. Solo cambia clase de tamaño y posición.
      entry.el.className = `widget span-${w.span || '1x1'}`;
      entry.el.dataset.span = w.span || '1x1';
      applySpan(entry.el, w.span || '1x1', cols);
      applyAppearance(entry.el, w.appearance);
      grid.appendChild(entry.el);
    }
    sections.push(section);
  }
  for (const [id, entry] of widgetCache) {
    if (!seen.has(id)) { entry.update?.stop?.(); widgetCache.delete(id); }
  }
  updaters = [...widgetCache.values()].map((e) => e.update).filter(Boolean);
  pagesEl.replaceChildren(...sections);
  fitAllGrids();
  queueFit();
  drawDots(displayPages.length);
  const target = Math.max(0, Math.min(displayPages.length - 1, keepPage));
  if (target > 0) pagesEl.scrollTo({ left: target * pagesEl.clientWidth });
  refreshStats();
}

// ¿Un evento config nos afecta? Sí si es de nuestro layout, del compartido
// (puede ser nuestro fallback) o si no trae layout (backend viejo).
function configEventApplies(data) {
  if (!data?.layout) return true;
  if (data.layout === 'shared') return true;
  if (myLayout && data.layout === myLayout) return true;
  if (data.deviceId && myDeviceId && data.deviceId === myDeviceId) return true;
  return false;
}

// Cambios sin refresh: SSE con token (fetch streaming, EventSource no
// puede mandar Authorization). Al guardar en el editor, el agente avisa
// y este panel recarga su config solo, preservando página y estado.
let eventsStarted = false;
async function startLiveUpdates() {
  if (eventsStarted || !token) return;
  eventsStarted = true;
  let failures = 0;
  while (token) {
    liveState = 'connecting'; setConn();
    try {
      const res = await fetch('/api/events', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok || !res.body) throw new Error(`events ${res.status}`);
      failures = 0; liveState = 'live'; setConn();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let split;
        while ((split = buffer.indexOf('\n\n')) >= 0) {
          const chunk = buffer.slice(0, split);
          buffer = buffer.slice(split + 2);
          const dataLine = chunk.split('\n').find((l) => l.startsWith('data:'));
          if (!dataLine) continue;
          const eventLine = chunk.split('\n').find((l) => l.startsWith('event:'));
          const eventType = eventLine ? eventLine.slice(6).trim() : 'config';
          try {
            const data = JSON.parse(dataLine.slice(5).trim());
            if (eventType === 'notification') {
              toast(data.message || data.title || t('Aviso de una regla'));
              navigator.vibrate?.(120);
              continue;
            }
            if (eventType === 'page') {
              const idx = Number.isInteger(data.pageIndex)
                ? data.pageIndex
                : displayPages.findIndex((pg) =>
                  (pg.sourceName || pg.name).toLowerCase() === String(data.page || data.pageName || '').toLowerCase());
              if (idx >= 0) {
                const pagesEl = $('#pages');
                pagesEl.scrollTo({ left: idx * pagesEl.clientWidth, behavior: 'smooth' });
              }
              continue;
            }
            if (eventType !== 'config') continue;
            if (!configEventApplies(data)) continue;
            if (data.version != null && configVersion != null
                && data.version !== configVersion) {
              await loadPanel();
              toast(t('✓ Panel actualizado'));
            } else if (data.version != null && configVersion == null) {
              configVersion = data.version;
            } else if (data.version == null) {
              await loadPanel();
              toast(t('✓ Panel actualizado'));
            }
          } catch { /* evento roto: ignorar */ }
        }
      }
    } catch { failures += 1; liveState = 'offline'; setConn(); }
    // Fallback: mientras SSE no conecta, revisar versión cada 5 s.
    const cfg = await api('/api/config');
    if (cfg.ok && cfg.version != null && configVersion != null
        && cfg.version !== configVersion) {
      await loadPanel(false, cfg);
      toast(t('✓ Panel actualizado'));
    }
    // Reconexión automática con backoff + jitter; sin internet espera
    // al evento online en vez de martillar.
    if (navigator.onLine === false) {
      await new Promise((r) => {
        const done = () => { removeEventListener('online', done); r(); };
        addEventListener('online', done);
        setTimeout(done, 15000);
      });
    } else {
      const backoff = Math.min(15000, 1000 * 2 ** Math.min(failures, 4));
      await new Promise((r) => setTimeout(r, backoff + Math.random() * 500));
    }
  }
  eventsStarted = false; liveState = 'offline'; setConn();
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

let statsInFlight = false;
async function refreshStats() {
  if (statsInFlight) return;
  statsInFlight = true;
  let r;
  try { r = await api('/api/stats'); } finally { statsInFlight = false; }
  if (r.ok) {
    stats = r.stats;
    webhooks = r.webhooks || {};
    statsHistory = r.history || null;
    for (const u of updaters) { try { u({ stats, webhooks, history: statsHistory, mode }); } catch { /* widget aislado */ } }
  } else if (r.error?.includes('pairing')) {
    localStorage.removeItem('deck-token');
    localStorage.removeItem('deck-device-id');
    clearOtherOwnersStorage(localStorage, null);
    token = null; myDeviceId = null; myProfile = null; stats = null;
    showPairing(t('El token ya no es válido. Emparejá de nuevo.'));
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
  const name = $('#pair-name').value.trim() || t('Teléfono');
  if (!code) { $('#pair-error').textContent = t('Ingresá el código.'); return; }
  const btn = $('#pair-btn');
  btn.disabled = true; btn.textContent = t('Emparejando…');
  const r = await api('/api/pair', { method: 'POST', body: JSON.stringify({ code, name }) });
  btn.disabled = false; btn.textContent = t('Emparejar');
  if (!r.ok) { $('#pair-error').textContent = r.error || t('No se pudo emparejar'); return; }
  token = r.token;
  localStorage.setItem('deck-token', token);
  myDeviceId = r.deviceId || null;
  myProfile = r.profile || null;
  if (myDeviceId) {
    localStorage.setItem('deck-device-id', myDeviceId);
    // Otra persona en este navegador: sus datos locales no quedan.
    clearOtherOwnersStorage(localStorage, myDeviceId);
  }
  showPanel();
  loadPanel(true).then(startLiveUpdates);
};
$('#pair-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#pair-btn').click(); });

$('#fullscreen-btn').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
};
$('#reload-btn').onclick = () => loadPanel();

// Idioma: selector compacto en topbar (y en pairing). Al cambiar se
// invalida la caché de widgets para que se re-monten traducidos, sin
// perder config ni página actual.
const langSelects = [];
function onLangChange() {
  applyI18n(document);
  for (const select of langSelects) {
    select.value = getLang();
    select.setAttribute('aria-label', t('Idioma'));
    select.title = t('Idioma');
  }
  setConn();
  for (const entry of widgetCache.values()) entry.update?.stop?.();
  widgetCache.clear();
  if (lastCfg) loadPanel(false, lastCfg);
  initUpdateBanner({ api, mount: $('#update-slot') });
  initVersionBadge({ api, badge: $('#app-version') });
}
langSelects.push(mountLangSelector($('#panel-lang'), onLangChange));
langSelects.push(mountLangSelector($('#pair-lang'), onLangChange));
applyI18n(document);
initUpdateBanner({ api, mount: $('#update-slot') });
initVersionBadge({ api, badge: $('#app-version') });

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

const pairFromQr = new URLSearchParams(location.search).get('pair');
if (pairFromQr && /^\d{6}$/.test(pairFromQr) && !token) {
  // Llegó escaneando el QR del agente/editor: emparejar directo.
  $('#pair-code').value = pairFromQr;
  showPairing(t('Código del QR cargado. Emparejando…'));
  history.replaceState(null, '', location.pathname);
  $('#pair-btn').click();
} else if (token) loadPanel().then(startLiveUpdates); else showPairing();
setInterval(() => { if (token && !document.hidden) refreshStats(); }, 2000);
// Reporte del dispositivo para reglas por umbral (batería/almacenamiento
// de ESTE teléfono). Solo números, cada 30 s.
async function reportDevice() {
  if (!token || document.hidden) return;
  const report = { online: navigator.onLine };
  try {
    const b = await navigator.getBattery?.();
    if (b) { report.battery = Math.round(b.level * 100); report.charging = b.charging; }
  } catch { /* no expuesto */ }
  try {
    const e = await navigator.storage?.estimate?.();
    if (e?.quota) report.storagePercent = Math.round((e.usage || 0) / e.quota * 100);
  } catch { /* no expuesto */ }
  api('/api/device/report', { method: 'POST', body: JSON.stringify(report) });
}
setInterval(reportDevice, 30000);
setTimeout(reportDevice, 3000);

// Grilla fina: al girar el teléfono se reaplica cols/rows por página.
window.matchMedia('(orientation: landscape)').addEventListener?.('change', () => {
  if (lastCfg) loadPanel(false, lastCfg);
  queueFit();
});
// Sin scroll en ningún tamaño: si cambia la caja útil (giro, banner,
// barra del navegador, fullscreen, safe area), la grilla se reajusta.
window.addEventListener('resize', queueFit);
window.visualViewport?.addEventListener('resize', queueFit);
if ('ResizeObserver' in window) {
  new ResizeObserver(queueFit).observe($('#pages'));
  new ResizeObserver(queueFit).observe($('#panel'));
}

addEventListener('online', () => { setConn(); refreshStats(); });
addEventListener('offline', () => { liveState = 'offline'; setConn(); });
addEventListener('beforeunload', () => {
  for (const entry of widgetCache.values()) {
    try { entry.update?.stop?.(); } catch { /* cierre */ }
  }
  widgetCache.clear();
});
