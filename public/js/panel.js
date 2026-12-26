import { RENDERERS } from './widgets.js?v=0.8.0';

const $ = (s) => document.querySelector(s);
let token = localStorage.getItem('deck-token');
let updaters = [];
let stats = null, webhooks = {}, mode = 'local';
let pageNames = [];
let configVersion = null;
const widgetCache = new Map(); // id -> { el, update, signature }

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

async function loadPanel(fromPairing = false, providedCfg = null) {
  const cfg = providedCfg || await api('/api/config');
  mode = cfg.mode || mode;
  if (!cfg.ok) {
    showPairing(fromPairing
      ? `Emparejado, pero no pude cargar el panel: ${cfg.error || 'error desconocido'}. Tocá Emparejar de nuevo o recargá.`
      : '');
    return;
  }
  const pagesEl = $('#pages');
  const keepPage = pagesEl.clientWidth
    ? Math.round(pagesEl.scrollLeft / pagesEl.clientWidth) : 0;
  configVersion = cfg.version ?? configVersion;
  showPanel();
  pageNames = cfg.pages.map((p) => p.name);
  const seen = new Set();
  const sections = [];
  for (const page of cfg.pages) {
    const section = document.createElement('section');
    section.className = 'page';
    section.setAttribute('aria-label', page.name);
    const grid = document.createElement('div');
    grid.className = 'grid';
    section.appendChild(grid);
    for (const w of page.widgets) {
      seen.add(w.id);
      const signature = `${w.type}|${JSON.stringify(w.props || {})}`;
      let entry = widgetCache.get(w.id);
      if (entry && entry.signature !== signature) {
        entry.update?.stop?.();
        widgetCache.delete(w.id);
        entry = null;
      }
      if (!entry) {
        const el = document.createElement('div');
        const renderer = RENDERERS[w.type];
        let update = null;
        if (!renderer) {
          el.innerHTML = `<div class="w-head"><h3>${w.type}</h3></div><div class="sub">Widget desconocido</div>`;
        } else {
          const mounted = renderer.mount(el, { id: w.id, props: w.props || {}, stats, webhooks, api, toast, mode });
          if (typeof mounted === 'function') update = mounted;
        }
        entry = { el, update, signature };
        widgetCache.set(w.id, entry);
      }
      // Reusar el elemento montado preserva estado local: notas, tareas,
      // pomodoro en marcha. Solo cambia clase de tamaño y posición.
      entry.el.className = `widget span-${w.span || '1x1'}`;
      grid.appendChild(entry.el);
    }
    sections.push(section);
  }
  for (const [id, entry] of widgetCache) {
    if (!seen.has(id)) { entry.update?.stop?.(); widgetCache.delete(id); }
  }
  updaters = [...widgetCache.values()].map((e) => e.update).filter(Boolean);
  pagesEl.replaceChildren(...sections);
  drawDots(cfg.pages.length);
  const target = Math.max(0, Math.min(cfg.pages.length - 1, keepPage));
  if (target > 0) pagesEl.scrollTo({ left: target * pagesEl.clientWidth });
  refreshStats();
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
    try {
      const res = await fetch('/api/events', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok || !res.body) throw new Error(`events ${res.status}`);
      failures = 0;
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
              toast(`🔔 ${data.message || data.title || 'Aviso de una regla'}`);
              navigator.vibrate?.(120);
              continue;
            }
            if (eventType === 'page') {
              const idx = pageNames.findIndex((n) =>
                n.toLowerCase() === String(data.page || '').toLowerCase());
              if (idx >= 0) {
                const pagesEl = $('#pages');
                pagesEl.scrollTo({ left: idx * pagesEl.clientWidth, behavior: 'smooth' });
              }
              continue;
            }
            if (eventType !== 'config') continue;
            if (data.version != null && configVersion != null
                && data.version !== configVersion) {
              await loadPanel();
              toast('✓ Panel actualizado');
            } else if (data.version != null && configVersion == null) {
              configVersion = data.version;
            }
          } catch { /* evento roto: ignorar */ }
        }
      }
    } catch { failures += 1; }
    // Fallback: mientras SSE no conecta, revisar versión cada 5 s.
    const cfg = await api('/api/config');
    if (cfg.ok && cfg.version != null && configVersion != null
        && cfg.version !== configVersion) {
      await loadPanel(false, cfg);
      toast('✓ Panel actualizado');
    }
    await new Promise((r) => setTimeout(r, Math.min(15000, 2000 * (failures + 1))));
  }
  eventsStarted = false;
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
  loadPanel(true).then(startLiveUpdates);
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

const pairFromQr = new URLSearchParams(location.search).get('pair');
if (pairFromQr && /^\d{6}$/.test(pairFromQr) && !token) {
  // Llegó escaneando el QR del agente/editor: emparejar directo.
  $('#pair-code').value = pairFromQr;
  showPairing('Código del QR cargado. Emparejando…');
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
