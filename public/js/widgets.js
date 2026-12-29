// Render de widgets del panel. Para agregar uno nuevo: definilo en
// src/widgets.js (registro) y sumá acá su mount() con el mismo id.
// mount(el, ctx) puede devolver una función update(ctx) que el panel llama
// en cada refresco de stats (cada 2 s).
// ctx = { id, props, stats, webhooks, api, toast, mode, history }.
// history = muestras de la última hora [{at,cpu,ram,rx,tx,battery}]
// (panel lo pasa desde /api/stats; si no viene, se lee de stats.history).
// i18n (fase 6): todo texto interno pasa por t(fraseEs, vars) de i18n.js;
// si el diccionario del frente no trae la frase, se usa WIDGET_PHRASES
// de i18n-widgets.js según locale(). Fechas/números con locale().
// mode 'public' (Coolify): los widgets de sistema son de ESTE dispositivo
// (APIs del navegador); los del agente se etiquetan «Servidor» y son
// opcionales. mode 'local' (agente en la PC): el agente es esta PC.

import { iconSvg } from './icons.js?v=0.27.2';
import { t as tBase, locale } from './i18n.js?v=0.27.2';
import { WIDGET_PHRASES } from './i18n-widgets.js?v=0.27.2';

const langOf = () => String(locale?.() || 'es').toLowerCase().slice(0, 2);
export function t(phrase, vars) {
  const lang = langOf();
  const own = lang !== 'es' ? WIDGET_PHRASES[lang]?.[phrase] : null;
  if (own) {
    return vars ? own.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m) : own;
  }
  try { return tBase(phrase, vars); } catch { return phrase; }
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gb = (n) => n == null ? '—' : (n / 1e9).toFixed(1) + ' GB';
const rate = (n) => n == null ? '—' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB/s' : Math.round(n / 1e3) + ' KB/s';
const dur = (s) => s == null ? '—' : s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.floor(s % 86400 / 3600)} h`
  : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : `${Math.floor(s / 60)} min`;

const head = (icon, title) =>
  `<div class="w-head"><span class="w-icon" aria-hidden="true">${iconSvg(icon)}</span><h3>${esc(t(title))}</h3></div>`;

function meter(el, icon, title, percent, sub, { invert = false, spark = '' } = {}) {
  const hot = invert ? percent != null && percent <= 15 : percent >= 85;
  el.innerHTML = `${head(icon, title)}
    <div class="big">${percent ?? '—'}${percent == null ? '' : '<small>%</small>'}</div>
    <div class="sub">${esc(sub)}</div>
    <div class="bar ${hot ? 'hot' : ''}"><i style="width:${Math.min(100, percent ?? 0)}%"></i></div>${spark}`;
}

// Acciones de PC (v0.14.0): el catálogo dice cuáles piden confirmación
// (suspender/apagar/reiniciar). Se cachea una vez por panel.
let pcCatalogCache = null;
async function pcCatalog(ctx) {
  if (!pcCatalogCache) {
    const r = await ctx.api('/api/actions/catalog').catch(() => null);
    pcCatalogCache = r?.ok ? r.actions : [];
  }
  return pcCatalogCache;
}
async function runPcButton(ctx, id, { confirmed = false } = {}) {
  const catalog = await pcCatalog(ctx);
  const found = catalog.find((a) => a.id === id);
  let confirmSend = confirmed;
  if (found?.requiresConfirmacion && !confirmed) {
    if (!confirm(t('¿Seguro que querés «{name}» en la PC?', { name: found.name }))) {
      return { ok: false, cancelled: true };
    }
    confirmSend = true;
  }
  return ctx.api(`/api/actions/${encodeURIComponent(id || '')}`, {
    method: 'POST', body: JSON.stringify({ confirm: confirmSend }) });
}

// Atajos web (v0.27.0): abren en la PC del agente local, NUNCA en el
// teléfono. El panel solo pide a /api/open-url y muestra el resultado;
// en público/demo el agente responde «Solo con agente local».
export async function openShortcutOnPc(ctx, url, source = 'atajo') {
  ctx.toast(t('Abriendo en la PC…'));
  let r;
  try {
    r = await ctx.api('/api/open-url', { method: 'POST',
      body: JSON.stringify({ url, source }) });
  } catch (e) {
    r = { ok: false, error: e?.message || t('No se pudo') };
  }
  ctx.toast(r?.ok ? `✓ ${t('Abierta en la PC')}` : `✗ ${r?.error || t('No se pudo')}`);
  return r;
}

// Datos locales aislados por persona/dispositivo (v0.20.0): cada clave
// lleva el deviceId; otro teléfono/persona en el mismo navegador no ve
// notas, tareas, gastos ni sesión IA del anterior.
export function scopedStorageKey(ctx, name) {
  const owner = String(ctx?.deviceId || 'local').replace(/[^a-zA-Z0-9_-]/g, '');
  return `deck:${owner}:${name}`;
}
export function clearOtherOwnersStorage(storage, keepDeviceId) {
  if (!storage) return 0;
  const keep = `deck:${String(keepDeviceId || 'local')}:`;
  let removed = 0;
  for (let i = storage.length - 1; i >= 0; i -= 1) {
    const key = storage.key(i);
    if (!key) continue;
    if ((key.startsWith('deck:') && !key.startsWith(keep))
        || /^deck-(notes|check|habits|counter|ai-session|shopping|expenses|water|steps|panel-clipboard|dnd|device-battery)/.test(key)) {
      storage.removeItem(key); removed += 1;
    }
  }
  return removed;
}
const sourceLabel = (ctx) => (ctx?.mode === 'public' ? t('Servidor') : t('Esta PC'));
const statWidget = (pick) => ({
  mount(el, ctx) { const u = (c) => pick(el, c.stats, sourceLabel(c), c); u(ctx); return u; },
});
const historyOf = (ctx) => ctx?.history?.samples || (Array.isArray(ctx?.history) ? ctx.history : null)
  || ctx?.stats?.history?.samples || [];

// ---- Datos de ESTE dispositivo (el que usa la app, no el servidor) ----
// Solo lo que el navegador expone de verdad; lo que no expone se dice.
export async function deviceSnapshot(nav = globalThis.navigator, win = globalThis) {
  const snap = {
    online: nav?.onLine ?? null,
    cores: nav?.hardwareConcurrency || null,
    memoryGB: nav?.deviceMemory || null,
    language: nav?.language || null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    platform: nav?.userAgentData?.platform || nav?.platform || null,
    model: null, touchPoints: nav?.maxTouchPoints ?? null,
    screen: win?.screen ? { w: win.screen.width, h: win.screen.height } : null,
    viewport: win?.innerWidth ? { w: win.innerWidth, h: win.innerHeight } : null,
    dpr: win?.devicePixelRatio || null,
    orientation: win?.innerWidth && win?.innerHeight
      ? (win.innerWidth > win.innerHeight ? 'landscape' : 'portrait')
      : (win?.screen?.orientation?.type || null),
    connection: nav?.connection ? {
      type: nav.connection.type || null,
      effectiveType: nav.connection.effectiveType || null,
      downlink: nav.connection.downlink ?? null,
      rtt: nav.connection.rtt ?? null,
      saveData: Boolean(nav.connection.saveData),
    } : null,
    battery: null, storage: null,
  };
  try {
    const ua = await nav?.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion']);
    if (ua?.model) snap.model = ua.model;
  } catch { /* no expuesto */ }
  try {
    const b = await nav?.getBattery?.();
    if (b) snap.battery = { level: Math.round(b.level * 100), charging: b.charging,
      dischargingTime: Number.isFinite(b.dischargingTime) ? b.dischargingTime : null };
  } catch { /* no expuesto */ }
  try {
    const e = await nav?.storage?.estimate?.();
    if (e && e.quota) snap.storage = { usage: e.usage || 0, quota: e.quota,
      percent: Math.round((e.usage || 0) / e.quota * 100) };
  } catch { /* no expuesto */ }
  return snap;
}
const deviceWidget = (title, draw) => ({
  mount(el, ctx) {
    el.innerHTML = `${head('◌', title)}<div class="big mid">…</div><div class="sub">${t('Leyendo este dispositivo…')}</div>`;
    let alive = true;
    const render = async () => { const d = await sharedDeviceSnapshot(); if (alive) draw(el, d, ctx); };
    render();
    const unsubTick = subscribeTick((n) => { if (n % 10 === 0) render(); });
    const on = () => render();
    addEventListener('online', on); addEventListener('offline', on);
    addEventListener('resize', on); addEventListener('orientationchange', on);
    return Object.assign(render, { stop: () => {
      alive = false; unsubTick();
      removeEventListener('online', on); removeEventListener('offline', on);
      removeEventListener('resize', on); removeEventListener('orientationchange', on);
    } });
  },
});
const noData = (el, icon, title, what) => {
  el.innerHTML = `${head(icon, title)}<div class="big mid">—</div>
    <div class="sub">${esc(t('{what} no disponible en este navegador', { what: t(what) }))}</div>`;
};

// ---- Temporizadores y red compartidos (rendimiento con 60+ widgets) ----
// Un solo intervalo de 1 s para todos los widgets que cuentan tiempo y
// una sola lectura de dispositivo cada 10 s, compartida entre widgets.
const tickSubs = new Set();
let tickTimer = null, tickCount = 0;
export function subscribeTick(fn) {
  tickSubs.add(fn);
  if (!tickTimer) {
    tickTimer = setInterval(() => {
      tickCount += 1;
      for (const f of [...tickSubs]) { try { f(tickCount); } catch { /* aislado */ } }
    }, 1000);
  }
  return () => {
    tickSubs.delete(fn);
    if (!tickSubs.size) { clearInterval(tickTimer); tickTimer = null; }
  };
}
let deviceCache = { at: 0, promise: null };
function sharedDeviceSnapshot() {
  if (!deviceCache.promise || Date.now() - deviceCache.at > 10000) {
    deviceCache = { at: Date.now(), promise: deviceSnapshot() };
  }
  return deviceCache.promise;
}
const fetchCache = new Map();
function fetchJson(url, ttlMs = 60000) {
  const hit = fetchCache.get(url);
  if (hit && Date.now() - hit.at < ttlMs) return hit.promise;
  const promise = fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });
  fetchCache.set(url, { at: Date.now(), promise });
  promise.catch(() => fetchCache.delete(url));
  return promise;
}
// JSON vía agente: evita CORS y redes que bloquean APIs desde el teléfono.
function proxyJson(ctx, url, ttlMs = 60000) {
  const key = `proxy:${url}`;
  const hit = fetchCache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.promise;
  const promise = (async () => {
    const r = await ctx.api(`/api/proxy?url=${encodeURIComponent(url)}`);
    if (!r || r.status == null || r.status >= 400) {
      throw new Error(r?.status ? `HTTP ${r.status}` : (r?.error || t('sin respuesta')));
    }
    return JSON.parse(r.body);
  })();
  fetchCache.set(key, { at: Date.now(), promise });
  promise.catch(() => fetchCache.delete(key));
  return promise;
}
// Lectura vía agente (RSS/estado): evita CORS sin claves.
async function proxyGet(ctx, url) {
  const r = await ctx.api(`/api/proxy?url=${encodeURIComponent(url)}`);
  if (!r || r.ok === false && !r.status) throw new Error(r?.error || t('Sin respuesta'));
  return r;
}
const num = (v, fallback) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
};
const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

// ---- Sparklines e historial (fase 6) ----
// Serie de una métrica desde muestras [{at,cpu,ram,rx,tx,battery}].
export function historySeries(samples, metric, now = Date.now(), windowMs = 3600000) {
  const key = { cpu: 'cpu', ram: 'ram', battery: 'battery', rx: 'rx', tx: 'tx' }[metric];
  if (!key || !Array.isArray(samples)) return [];
  const atMs = (x) => (typeof x.at === 'number' ? x.at : Date.parse(x.at));
  return samples
    .filter((x) => x && Number.isFinite(Number(x[key])) && x[key] != null
      && atMs(x) >= now - windowMs)
    .map((x) => ({ at: atMs(x), value: Number(x[key]) }));
}
export function sparklinePoints(values, width = 100, height = 28, pad = 2) {
  const nums = (values || []).map(Number).filter(Number.isFinite);
  if (!nums.length) return '';
  if (nums.length === 1) return `${pad},${height / 2} ${width - pad},${height / 2}`;
  const min = Math.min(...nums), max = Math.max(...nums);
  const span = max - min;
  return nums.map((v, i) => {
    const x = pad + i / (nums.length - 1) * (width - pad * 2);
    const y = span === 0 ? height / 2
      : height - pad - (v - min) / span * (height - pad * 2);
    return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
  }).join(' ');
}
export function sparklineSvg(values, { width = 100, height = 28, label = '' } = {}) {
  const series = Array.isArray(values?.[0]) ? values : [values];
  const lines = series.filter((vals) => (vals || []).length >= 2).map((vals, i) => {
    const pts = sparklinePoints(vals, width, height);
    return pts ? `<polyline points="${pts}" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity="${i ? 0.45 : 1}"/>` : '';
  }).join('');
  if (!lines) return '';
  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"
    style="width:100%;height:${height}px;display:block;margin-top:4px" role="img"
    aria-label="${esc(label)}">${lines}</svg>`;
}
const sparkFor = (ctx, metric, label) => {
  const vals = historySeries(historyOf(ctx), metric).map((x) => x.value);
  return vals.length >= 2 ? sparklineSvg(vals, { label }) : '';
};
// Historial local de batería de ESTE dispositivo (el agente no lo conoce).
function deviceBatteryHistory(level, ctx = null) {
  const key = scopedStorageKey(ctx, 'device-battery-history');
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem(key) || '[]'); } catch { rows = []; }
  const now = Date.now();
  rows = rows.filter((r) => r && now - r.at < 3600000 && Number.isFinite(r.level));
  if (!rows.length || now - rows[rows.length - 1].at >= 60000) {
    rows.push({ at: now, level });
    try { localStorage.setItem(key, JSON.stringify(rows)); } catch { /* sin storage */ }
  }
  return rows;
}
export function nextStackIndex(current, total, dir = 1) {
  if (!total || total < 1) return 0;
  return ((current + dir) % total + total) % total;
}
export function summarizeCiRuns(data) {
  const runs = Array.isArray(data?.workflow_runs) ? data.workflow_runs : [];
  return runs.map((r) => ({
    name: r.name || r.display_title || '—',
    status: r.status || null,
    conclusion: r.conclusion || null,
    branch: r.head_branch || null,
    at: r.created_at || r.updated_at || null,
    url: r.html_url || null,
    ok: r.conclusion === 'success',
    running: r.status !== 'completed',
  }));
}
export function summarizePullRequests(data) {
  const prs = Array.isArray(data) ? data : [];
  return prs.map((pr) => ({
    number: pr.number, title: pr.title || '—',
    author: pr.user?.login || null, draft: Boolean(pr.draft),
    reviewers: (pr.requested_reviewers || []).map((r) => r.login).filter(Boolean),
    at: pr.updated_at || pr.created_at || null, url: pr.html_url || null,
  }));
}
export const PRAYER_ORDER = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
export function parsePrayerTimings(data) {
  const timings = data?.data?.timings || data?.timings || {};
  return PRAYER_ORDER.filter((name) => timings[name])
    .map((name) => ({ name, time: String(timings[name]).slice(0, 5) }));
}
export function nextPrayer(timings, now = new Date()) {
  const rows = Array.isArray(timings) ? timings : parsePrayerTimings(timings);
  const mins = now.getHours() * 60 + now.getMinutes();
  for (const row of rows) {
    const [h, m] = row.time.split(':').map(Number);
    if (h * 60 + m > mins) return { ...row, inMinutes: h * 60 + m - mins, tomorrow: false };
  }
  if (!rows.length) return null;
  const [h, m] = rows[0].time.split(':').map(Number);
  return { ...rows[0], inMinutes: 1440 - mins + h * 60 + m, tomorrow: true };
}
export function unreadCount(notifications) {
  return (notifications || []).filter((n) => n && !n.read).length;
}
const weekdayLetters = () => [0, 1, 2, 3, 4, 5, 6].map((i) =>
  new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'narrow' }));
function buttonWidget(icon, title, label, onClick, sub = '') {
  return { mount(el, ctx) {
    el.innerHTML = `${head(icon, title)}<button class="big-btn">${esc(t(label))}</button>${sub ? `<div class="sub">${esc(t(sub))}</div>` : ''}`;
    el.querySelector('button').onclick = () => onClick(ctx, el);
  } };
}
function asyncWidget(icon, title, load, ttlSec = 300) {
  return { mount(el, ctx) {
    let alive = true;
    const render = async () => {
      try { const html = await load(ctx); if (alive) el.innerHTML = html; }
      catch (e) {
        if (alive) el.innerHTML = `${head(icon, title)}<div class="big mid">—</div><div class="sub">${esc(t('Sin datos: {error}', { error: e.message || t('error de red') }))}</div>`;
      }
    };
    el.innerHTML = `${head(icon, title)}<div class="big mid">…</div><div class="sub">${t('Cargando…')}</div>`;
    render();
    const unsub = subscribeTick((n) => { if (n % ttlSec === 0) render(); });
    return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
  } };
}


// Estado OBS compartido entre widgets (v0.15.1): una sola lectura en
// vuelo + caché corta; los ticks no disparan pedidos ni conexiones.
let obsStateFlight = null;
let obsStateCache = null;
function obsState(ctx, force = false) {
  if (!force && obsStateCache && Date.now() - obsStateCache.at < 2000) {
    return Promise.resolve(obsStateCache.value);
  }
  if (obsStateFlight) return obsStateFlight;
  obsStateFlight = ctx.api('/api/obs/state')
    .then((r) => { obsStateCache = { at: Date.now(), value: r }; return r; })
    .finally(() => { obsStateFlight = null; });
  return obsStateFlight;
}
function obsErrorText(obs) {
  if (obs?.configured === false) return t('Sin OBS configurado: configuralo en el editor → OBS.');
  return obs?.error || t('OBS desconectado: revisá la conexión en el editor → OBS.');
}
function obsToggleWidget(icon, title, action, isOn, timecodeOf) {
  return { mount(el, ctx) {
    let alive = true;
    const draw = async (force = false) => {
      const r = await obsState(ctx, force);
      if (!alive) return;
      const obs = r.obs || r;
      if (!obs.ok) {
        el.innerHTML = `${head(icon, title)}<div class="big mid">—</div><div class="sub">${esc(obsErrorText(obs))}</div>`;
        return;
      }
      const on = isOn(obs);
      el.innerHTML = `${head(icon, title)}
        <button class="big-btn ${on ? 'bad-text' : ''}">${on ? '■' : '●'}</button>
        <div class="sub">● ${t('OBS conectado')}${obs.currentScene ? ` · ${esc(obs.currentScene)}` : ''}</div><div class="sub">${on ? `${t('Activo')}${timecodeOf(obs) ? ` · ${esc(timecodeOf(obs))}` : ''}` : t('Detenido')}</div>`;
      el.querySelector('button').onclick = async () => {
        const res = await ctx.api('/api/obs/action', { method: 'POST',
          body: JSON.stringify({ action }) });
        ctx.toast(res.ok ? res.label : (res.error || t('No se pudo')));
        draw(true);
      };
    };
    draw();
    const unsub = subscribeTick((n) => { if (n % 5 === 0) draw(); });
    return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
  } };
}

// ---- v0.17.0: 65 widgets nuevos, helpers compartidos ----
// Un solo listener de orientación y un solo watch GPS para todos los
// widgets que los usan; APIs web por proxyJson/proxyGet con caché y
// ticks por subscribeTick (nada de intervalos ni sockets por widget).
const storeGet = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); }
  catch { return fallback; }
};
const storeSet = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin storage */ }
};
const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function copyText(ctx, text, label = 'Copiado') {
  try { await navigator.clipboard.writeText(String(text)); ctx.toast(`✓ ${t(label)}`); return true; }
  catch { ctx.toast(`✗ ${t('No se pudo copiar')}`); return false; }
}
const rowsHtml = (rows) => `<div class="knj-items">${rows.map(([a, b]) =>
  `<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('')}</div>`;
const emptyWidget = (icon, title, sub) =>
  `${head(icon, title)}<div class="big mid">—</div><div class="sub">${esc(sub)}</div>`;

// Orientación compartida (brújula + nivel): un listener, N suscriptores.
const orientationSubs = new Set();
let orientationState = null;
let orientationListening = false;
function onOrientationEvent(e) {
  const heading = e.webkitCompassHeading != null ? e.webkitCompassHeading
    : (e.alpha != null ? (360 - e.alpha) % 360 : null);
  orientationState = { heading, alpha: e.alpha, beta: e.beta, gamma: e.gamma,
    absolute: Boolean(e.absolute || e.webkitCompassHeading != null) };
  for (const fn of [...orientationSubs]) { try { fn(orientationState); } catch { /* aislado */ } }
}
function subscribeOrientation(fn) {
  orientationSubs.add(fn);
  if (!orientationListening && typeof addEventListener === 'function') {
    addEventListener('deviceorientationabsolute', onOrientationEvent);
    addEventListener('deviceorientation', onOrientationEvent);
    orientationListening = true;
  }
  if (orientationState) fn(orientationState);
  return () => {
    orientationSubs.delete(fn);
    if (!orientationSubs.size && orientationListening) {
      removeEventListener('deviceorientationabsolute', onOrientationEvent);
      removeEventListener('deviceorientation', onOrientationEvent);
      orientationListening = false;
    }
  };
}
export function compassPoint(deg) {
  if (deg == null || !Number.isFinite(Number(deg))) return null;
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return points[Math.round(((Number(deg) % 360) + 360) % 360 / 45) % 8];
}
function orientationWidget(icon, title, draw) {
  return { mount(el, ctx) {
    let alive = true;
    const render = (state) => { if (alive) draw(el, state, ctx); };
    const needsPermission = typeof globalThis.DeviceOrientationEvent?.requestPermission === 'function';
    if (needsPermission && !orientationState) {
      el.innerHTML = `${head(icon, title)}<button class="big-btn">${t('Activar sensor')}</button>
        <div class="sub">${t('Este navegador pide permiso para el sensor de orientación.')}</div>`;
      el.querySelector('button').onclick = async () => {
        try {
          const r = await globalThis.DeviceOrientationEvent.requestPermission();
          if (r !== 'granted') ctx.toast(`✗ ${t('Permiso denegado en este dispositivo')}`);
        } catch { ctx.toast(`✗ ${t('Sensor no disponible en este navegador')}`); }
      };
    } else if (!('DeviceOrientationEvent' in globalThis)) {
      el.innerHTML = emptyWidget(icon, title, t('Sensor no disponible en este navegador'));
    } else {
      el.innerHTML = `${head(icon, title)}<div class="big mid">…</div>
        <div class="sub">${t('Mové el dispositivo para leer el sensor.')}</div>`;
    }
    const unsub = subscribeOrientation(render);
    return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
  } };
}

// GPS compartido: un solo watchPosition para velocidad/altitud/coordenadas.
const gpsSubs = new Set();
let gpsWatchId = null;
let gpsState = null;
function subscribeGps(fn) {
  gpsSubs.add(fn);
  if (gpsState) fn(gpsState);
  if (gpsWatchId == null && globalThis.navigator?.geolocation) {
    gpsWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        gpsState = { ok: true, coords: pos.coords, at: pos.timestamp };
        for (const f of [...gpsSubs]) { try { f(gpsState); } catch { /* aislado */ } }
      },
      (err) => {
        gpsState = { ok: false, code: err.code };
        for (const f of [...gpsSubs]) { try { f(gpsState); } catch { /* aislado */ } }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
  }
  return () => {
    gpsSubs.delete(fn);
    if (!gpsSubs.size && gpsWatchId != null) {
      navigator.geolocation.clearWatch(gpsWatchId);
      gpsWatchId = null;
    }
  };
}
function gpsWidget(icon, title, draw) {
  return { mount(el, ctx) {
    let alive = true;
    if (!globalThis.navigator?.geolocation) {
      el.innerHTML = emptyWidget(icon, title, t('GPS no disponible en este navegador'));
      return Object.assign(() => {}, { stop: () => {} });
    }
    el.innerHTML = `${head(icon, title)}<div class="big mid">…</div>
      <div class="sub">${t('Buscando señal GPS…')}</div>`;
    const unsub = subscribeGps((state) => {
      if (!alive) return;
      if (!state.ok) {
        el.innerHTML = emptyWidget(icon, title, state.code === 1
          ? t('Permiso denegado en este dispositivo') : t('No se pudo obtener la ubicación'));
        return;
      }
      draw(el, state.coords, ctx);
    });
    return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
  } };
}

// Fechas / astronomía local (sin APIs): sol NOAA simplificado y luna.
export function parseDateOnly(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1
    && d.getDate() === Number(m[3]) ? d : null;
}
export function daysBetweenDates(a, b) {
  const da = parseDateOnly(a), db = parseDateOnly(b);
  if (!da || !db) return null;
  const total = Math.round((db - da) / 86400000);
  let business = 0;
  const step = total >= 0 ? 1 : -1;
  const cur = new Date(da);
  for (let i = 0; i < Math.abs(total); i++) {
    cur.setDate(cur.getDate() + step);
    if (cur.getDay() >= 1 && cur.getDay() <= 5) business += step;
  }
  return { total, business };
}
export function exactAge(birth, now = new Date()) {
  const b = parseDateOnly(birth);
  if (!b || b > now) return null;
  let years = now.getFullYear() - b.getFullYear();
  let months = now.getMonth() - b.getMonth();
  let days = now.getDate() - b.getDate();
  if (days < 0) {
    months -= 1;
    days += new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  }
  if (months < 0) { years -= 1; months += 12; }
  return { years, months, days,
    totalDays: Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - b) / 86400000) };
}
export function moonPhase(date = new Date()) {
  const synodic = 29.53058867;
  const knownNew = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
  const age = ((date.getTime() / 86400000 - knownNew) % synodic + synodic) % synodic;
  const illumination = Math.round((1 - Math.cos(2 * Math.PI * age / synodic)) / 2 * 100);
  const names = ['Luna nueva', 'Creciente', 'Cuarto creciente', 'Gibosa creciente',
    'Luna llena', 'Gibosa menguante', 'Cuarto menguante', 'Menguante'];
  return { ageDays: Math.round(age * 10) / 10, illumination,
    name: names[Math.floor(((age / synodic) * 8 + 0.5) % 8)] };
}
export function sunTimes(date = new Date(), lat = -30.9053, lon = -55.5508) {
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getFullYear(), 0, 0);
  const day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 86400000);
  const lngHour = lon / 15;
  const calc = (isSunrise) => {
    const t = day + ((isSunrise ? 6 : 18) - lngHour) / 24;
    const M = (0.9856 * t) - 3.289;
    let L = M + (1.916 * Math.sin(M * rad)) + (0.020 * Math.sin(2 * M * rad)) + 282.634;
    L = ((L % 360) + 360) % 360;
    let RA = Math.atan(0.91764 * Math.tan(L * rad)) / rad;
    RA = ((RA % 360) + 360) % 360;
    RA += (Math.floor(L / 90) * 90) - (Math.floor(RA / 90) * 90);
    RA /= 15;
    const sinDec = 0.39782 * Math.sin(L * rad);
    const cosDec = Math.cos(Math.asin(sinDec));
    const cosH = (Math.cos(90.833 * rad) - (sinDec * Math.sin(lat * rad)))
      / (cosDec * Math.cos(lat * rad));
    if (cosH > 1 || cosH < -1) return null; // día/noche polar
    let H = isSunrise ? 360 - Math.acos(cosH) / rad : Math.acos(cosH) / rad;
    H /= 15;
    const T = H + RA - (0.06571 * t) - 6.622;
    return ((T - lngHour) % 24 + 24) % 24; // hora UTC decimal
  };
  const sunriseUtc = calc(true), sunsetUtc = calc(false);
  if (sunriseUtc == null || sunsetUtc == null) return null;
  const offsetMin = -date.getTimezoneOffset();
  const toLocal = (utcHour) => {
    const mins = Math.round(utcHour * 60 + offsetMin);
    return ((mins % 1440) + 1440) % 1440;
  };
  const sunrise = toLocal(sunriseUtc), sunset = toLocal(sunsetUtc);
  const daylightMin = ((sunset - sunrise) % 1440 + 1440) % 1440;
  const noon = (sunrise + daylightMin / 2) % 1440;
  const fmt = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(Math.round(mins % 60)).padStart(2, '0')}`;
  return { sunrise: fmt(sunrise), sunset: fmt(sunset), solarNoon: fmt(noon),
    daylightMin, sunriseMin: sunrise, sunsetMin: sunset };
}
export function periodProgress(kind, now = new Date()) {
  let start, end;
  if (kind === 'day') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  } else if (kind === 'week') {
    const monday = new Date(now.getFullYear(), now.getMonth(),
      now.getDate() - ((now.getDay() + 6) % 7));
    start = monday;
    end = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7);
  } else {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  }
  const percent = Math.max(0, Math.min(100, Math.round((now - start) / (end - start) * 100)));
  return { percent, remainingMs: Math.max(0, end - now), start, end };
}
export function bmiValue(weightKg, heightCm) {
  const w = Number(weightKg), h = Number(heightCm) / 100;
  if (!(w > 0) || !(h > 0)) return null;
  const bmi = w / (h * h);
  const label = bmi < 18.5 ? 'Bajo peso' : bmi < 25 ? 'Saludable'
    : bmi < 30 ? 'Sobrepeso' : 'Obesidad';
  return { bmi: Math.round(bmi * 10) / 10, label };
}
const MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.',
  h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', ñ: '--.--',
  o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-',
  w: '.--', x: '-..-', y: '-.--', z: '--..', 1: '.----', 2: '..---', 3: '...--',
  4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', 0: '-----',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', '!': '-.-.--', '/': '-..-.' };
export function textToMorse(text) {
  return String(text || '').toLowerCase().split('').map((ch) =>
    ch === ' ' ? '/' : (MORSE[ch] || '')).filter(Boolean).join(' ');
}
export function morseToText(morse) {
  const rev = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
  return String(morse || '').trim().split(/\s+/).map((code) =>
    code === '/' ? ' ' : (rev[code] || '�')).join('').replace(/ +/g, ' ').trim();
}
export function textStats(text) {
  const s = String(text || '');
  return { chars: s.length, words: s.trim() ? s.trim().split(/\s+/).length : 0,
    lines: s ? s.split('\n').length : 0,
    sentences: (s.match(/[.!?…]+/g) || []).length };
}
export function transformText(text, mode) {
  const s = String(text || '');
  if (mode === 'upper') return s.toUpperCase();
  if (mode === 'lower') return s.toLowerCase();
  if (mode === 'title') return s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  if (mode === 'url') return encodeURIComponent(s);
  if (mode === 'binary') return [...new TextEncoder().encode(s)]
    .map((b) => b.toString(2).padStart(8, '0')).join(' ');
  if (mode === 'hex') return [...new TextEncoder().encode(s)]
    .map((b) => b.toString(16).padStart(2, '0')).join(' ');
  return s;
}
export function estimateTokens(text) {
  const s = String(text || '');
  const words = textStats(s).words;
  // Estimación honesta: ~4 caracteres/token en español/inglés, rango amplio.
  return { chars: s.length, words,
    estimate: s ? Math.max(1, Math.round(s.length / 4)) : 0,
    low: s ? Math.max(1, Math.round(s.length / 5)) : 0,
    high: s ? Math.max(1, Math.round(s.length / 3)) : 0 };
}
export function systemHealth(stats) {
  const parts = [];
  const add = (label, value, warn, bad, invert = false) => {
    if (value == null || !Number.isFinite(Number(value))) return;
    const v = Number(value);
    const state = invert ? (v <= bad ? 'bad' : v <= warn ? 'warn' : 'ok')
      : (v >= bad ? 'bad' : v >= warn ? 'warn' : 'ok');
    parts.push({ label, value: v, state });
  };
  add('CPU', stats?.cpu?.percent, 75, 92);
  add('RAM', stats?.ram?.usedPercent, 80, 95);
  add('Disco', stats?.disk?.usedPercent, 85, 95);
  add('Temperatura', stats?.temperature?.celsius, 75, 90);
  add('Batería PC', stats?.pcBattery?.percent, 25, 10, true);
  if (!parts.length) return { score: null, label: 'Sin datos', parts };
  const penalty = parts.reduce((acc, p) => acc + (p.state === 'bad' ? 30 : p.state === 'warn' ? 12 : 0), 0);
  const score = Math.max(0, 100 - penalty);
  return { score, label: score >= 85 ? 'Bien' : score >= 60 ? 'Atención' : 'Crítico', parts };
}
export function decodeEntities(text) {
  return String(text || '')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function progressWidget(icon, title, kind) {
  return { mount(el) {
    const draw = () => {
      const p = periodProgress(kind);
      const left = kind === 'day' ? dur(Math.round(p.remainingMs / 1000))
        : t('{n} días', { n: Math.ceil(p.remainingMs / 86400000) });
      meter(el, icon, title, p.percent, t('Quedan {tiempo}', { tiempo: left }));
    };
    draw();
    const unsub = subscribeTick((n) => { if (n % 30 === 0) draw(); });
    return Object.assign(draw, { stop: unsub });
  } };
}
function localListWidget(icon, title, placeholder, keyPrefix) {
  return { mount(el, ctx) {
    const key = scopedStorageKey(ctx, `${keyPrefix}-${ctx.id}`);
    let items = storeGet(key, []);
    if (!Array.isArray(items)) items = [];
    const save = () => storeSet(key, items);
    const draw = () => {
      el.innerHTML = `${head(icon, title)}<div class="check-list">${items.map((it, i) =>
        `<label class="check-item ${it.done ? 'done' : ''}"><input type="checkbox" data-i="${i}" ${it.done ? 'checked' : ''}><span>${esc(it.text)}</span></label>`).join('')
        || `<div class="sub">${t('Lista vacía: agregá el primer ítem.')}</div>`}</div>
        <div class="check-add"><input placeholder="${esc(t(placeholder))}" aria-label="${esc(t(placeholder))}"><button data-add aria-label="${t('Agregar')}">+</button></div>
        ${items.some((it) => it.done) ? `<div class="btn-row"><button data-clear>${t('Borrar tildados')}</button></div>` : ''}`;
      el.querySelectorAll('input[type=checkbox]').forEach((c) => c.addEventListener('change', () => {
        items[Number(c.dataset.i)].done = c.checked; save(); draw();
      }));
      const input = el.querySelector('.check-add input');
      const add = () => {
        if (!input.value.trim()) return;
        items.push({ text: input.value.trim().slice(0, 120), done: false });
        save(); draw();
      };
      el.querySelector('[data-add]').addEventListener('click', add);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
      const clear = el.querySelector('[data-clear]');
      if (clear) clear.onclick = () => { items = items.filter((it) => !it.done); save(); draw(); };
    };
    draw();
  } };
}
function snippetWidget(icon, title, ctx, rawItems, { saveKey = null } = {}) {
  let items = String(rawItems || '').split('|').map((x) => x.trim()).filter(Boolean);
  if (saveKey) {
    const saved = storeGet(saveKey, null);
    if (Array.isArray(saved) && saved.length) items = saved;
  }
  return { items, html: `${head(icon, title)}<div class="ai-list">${items.length
    ? items.map((item, i) => `<button class="ai-item" data-snippet="${i}" style="text-align:left;width:100%">
      <span class="ai-item-main"><b>${esc(item)}</b><small>${t('Tocá para copiar')}</small></span></button>`).join('')
    : `<div class="sub">${t('Configurá los textos en el editor.')}</div>`}</div>` };
}
function bindSnippets(el, ctx, items) {
  el.querySelectorAll('[data-snippet]').forEach((b) => b.onclick = () =>
    copyText(ctx, items[Number(b.dataset.snippet)]));
}
const latLon = (ctx) => ({ lat: num(ctx.props.lat, -30.9053), lon: num(ctx.props.lon, -55.5508),
  label: ctx.props.label || 'Rivera' });
const cleanDomain = (value, fallback = 'knjpro.site') =>
  String(value || fallback).trim().toLowerCase()
    .replace(/^https?:\/\//, '').split('/')[0].replace(/[^a-z0-9.-]/g, '') || fallback;


// Lectura total de la PC (v0.24.0): el widget muestra el nivel de
// permiso de este teléfono y abre el explorador completo (overlay).
// En servidor/demo el agente lo bloquea y acá se dice tal cual.
const pcToken = () => {
  try {
    return localStorage.getItem('deck-token')
      || localStorage.getItem('deck-admin-token');
  } catch { return null; }
};
function pcExplorerWidget(icon, title, section) {
  return { mount(el, ctx) {
    let alive = true;
    const draw = async () => {
      const r = await ctx.api('/api/pc/status').catch(() => null);
      if (!alive) return;
      const levelText = !r?.ok ? t('Sin respuesta del agente')
        : r.blocked ? (r.elevationHint || t('Bloqueado en este modo'))
        : r.level === 'admin' ? t('Dueño: lectura, descarga y control totales')
        : r.level === 'control' ? t('Lectura + descarga + control')
        : r.level === 'download' ? t('Lectura total + descarga')
        : r.level === 'read' ? t('Solo lectura total')
        : t('Sin permiso: el dueño lo activa en el editor → Permisos de la PC');
      el.innerHTML = `${head(icon, title)}
        <div class="sub">${esc(levelText)}</div>
        ${r?.ok && !r.blocked ? `<div class="sub">${r.elevated
          ? t('Agente elevado: lee también lo protegido del sistema.')
          : t('Agente sin elevar: lee lo que tu usuario puede leer.')}</div>` : ''}
        <div class="btn-row"><button data-pc-open ${r?.canRead ? '' : 'disabled'}>${t('Abrir')}</button></div>`;
      const btn = el.querySelector('[data-pc-open]');
      if (btn) btn.onclick = async () => {
        const mod = await import('./pc-access.js?v=0.27.2').catch(() => null);
        if (!mod?.openPcExplorer) { ctx.toast(t('No se pudo cargar el explorador')); return; }
        mod.openPcExplorer({ getToken: pcToken,
          initialPath: ctx.props.path || null, section,
          registryKey: ctx.props.key || null });
      };
    };
    draw();
    return Object.assign(() => {}, { stop: () => { alive = false; } });
  } };
}

// Estado de la PC en vivo (v0.25.0): stream SSE 1/s compartido entre
// widgets; pausa solo cuando el panel queda oculto (pc-live.js).
function pcLiveWidget() {
  return { mount(el, ctx) {
    let alive = true;
    let unsubscribe = null;
    let lastState = 'connecting';
    let lastDetail = null;
    let lastSample = null;
    let history = null;
    const draw = () => {
      if (!alive) return;
      const s = lastSample;
      const stateText = lastState === 'live' ? t('En vivo · 1 muestra/s')
        : lastState === 'paused' ? t('Pausado')
        : lastState === 'denied' ? (lastDetail || t('Sin permiso: el dueño lo activa en el editor → Permisos de la PC'))
        : lastState === 'offline' ? t('Desconectado, reconectando…')
        : t('Conectando…');
      const pct = (v) => v == null ? '—' : `${Math.round(v)}%`;
      const rateText = (v) => v == null ? '—'
        : v > 1e6 ? `${(v / 1e6).toFixed(1)} MB/s` : `${Math.round(v / 1e3)} KB/s`;
      const spark = history && history.series.cpu.length >= 2
        ? sparklineSvg(history.series.cpu.map((v) => v ?? 0),
            { label: t('CPU último minuto') }) : '';
      el.innerHTML = `${head('◉', 'Estado de la PC en vivo')}
        <div class="big mid">${s ? `CPU ${pct(s.cpu?.percent)}` : '—'}</div>
        <div class="sub">${esc(stateText)}${s ? `<br>RAM ${pct(s.ram?.usedPercent)} · ↓ ${rateText(s.network?.rxRate)} · ↑ ${rateText(s.network?.txRate)}<br>${t('Última muestra')}: ${esc(new Date(s.at).toLocaleTimeString(locale()))}` : ''}</div>
        ${spark}
        <div class="btn-row"><button data-pc-live-open>${t('Ver en vivo')}</button></div>`;
      const btn = el.querySelector('[data-pc-live-open]');
      if (btn) btn.onclick = async () => {
        const mod = await import('./pc-live.js?v=0.27.2').catch(() => null);
        if (!mod?.openPcLive) { ctx.toast(t('No se pudo cargar el estado en vivo')); return; }
        mod.openPcLive({ getToken: pcToken });
      };
    };
    draw();
    import('./pc-live.js?v=0.27.2').then((mod) => {
      if (!alive || !mod?.subscribePcLive) return;
      unsubscribe = mod.subscribePcLive(pcToken,
        (sample, hist) => { lastSample = sample; history = hist; lastState = 'live'; draw(); },
        (state, detail, sample, hist) => {
          lastState = state; lastDetail = detail;
          if (sample) lastSample = sample;
          if (hist) history = hist;
          draw();
        });
    }).catch(() => { lastState = 'offline'; draw(); });
    return Object.assign(() => {}, { stop: () => {
      alive = false; unsubscribe?.();
    } });
  } };
}


// Rendimiento (v0.27.0): 4 tarjetas estilo captura sobre el mismo
// stream compartido 1 s. Sin permiso/servidor: se dice tal cual.
function perfWidget(kind) {
  return { mount(el, ctx) {
    let alive = true;
    let unsubscribe = null;
    let mod = null;
    let lastSample = null;
    let lastHistory = null;
    let lastState = 'connecting';
    let lastDetail = null;
    const draw = () => {
      if (!alive || !mod?.perfCardHtml) return;
      if (!lastSample && (lastState === 'denied' || lastState === 'offline')) {
        el.innerHTML = `<section class="perf-card perf-${kind}">
          <div class="perf-head"><span class="perf-title">${kind.toUpperCase()}</span></div>
          <div class="perf-wait">${esc(lastDetail
            || t('Sin permiso: el dueño lo activa en el editor → Permisos de la PC'))}</div>
          </section>`;
        return;
      }
      el.innerHTML = mod.perfCardHtml(kind, lastSample, lastHistory);
    };
    el.innerHTML = `<section class="perf-card perf-${kind}">
      <div class="perf-head"><span class="perf-title">${kind.toUpperCase()}</span></div>
      <div class="perf-wait">${esc(t('Conectando con el agente…'))}</div></section>`;
    import('./pc-live.js?v=0.27.2').then((m) => {
      if (!alive || !m?.subscribePcLive) return;
      mod = m;
      unsubscribe = m.subscribePcLive(pcToken,
        (sample, hist) => {
          lastSample = sample; lastHistory = hist; lastState = 'live'; draw();
        },
        (state, detail, sample, hist) => {
          lastState = state; lastDetail = detail;
          if (sample) lastSample = sample;
          if (hist) lastHistory = hist;
          draw();
        });
    }).catch(() => { lastState = 'offline'; draw(); });
    return Object.assign(() => {}, { stop: () => {
      alive = false; unsubscribe?.();
    } });
  } };
}

export const RENDERERS = {
  clock: {
    mount(el) {
      const tick = () => {
        const d = new Date();
        el.innerHTML = `${head('◷', 'Reloj')}
          <div class="big">${d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</div>
          <div class="sub">${esc(d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }))}</div>`;
      };
      tick();
      const unsub = subscribeTick(tick);
      return Object.assign(tick, { stop: unsub });
    },
  },
  battery: deviceWidget('Batería', (el, d, ctx) => {
    if (!d.battery) return noData(el, '▭', 'Batería', 'La batería');
    const left = d.battery.dischargingTime
      ? ` · ${t('quedan {tiempo}', { tiempo: dur(d.battery.dischargingTime) })}` : '';
    const rows = deviceBatteryHistory(d.battery.level, ctx);
    meter(el, '▭', 'Batería', d.battery.level,
      `${t('Este dispositivo')} · ${d.battery.charging ? t('cargando') : `${t('descargando')}${left}`}`,
      { invert: true, spark: rows.length >= 2
        ? sparklineSvg(rows.map((r) => r.level), { label: t('Historial de batería') }) : '' });
  }),
  connection: deviceWidget('Conexión', (el, d) => {
    const c = d.connection;
    const big = d.online === false ? t('Sin conexión')
      : (c?.effectiveType ? c.effectiveType.toUpperCase() : t('En línea'));
    const bits = [];
    if (c?.type) bits.push(c.type === 'wifi' ? 'Wi-Fi' : c.type);
    if (c?.downlink != null) bits.push(`↓ ${c.downlink} Mb/s ${t('aprox.')}`);
    if (c?.rtt != null) bits.push(`ping ${c.rtt} ms`);
    if (c?.saveData) bits.push(t('ahorro de datos'));
    el.innerHTML = `${head('⇅', 'Conexión')}
      <div class="big mid">${esc(big)}</div>
      <div class="sub">${esc(bits.join(' · ') || t('Tipo de red no disponible en este navegador'))}</div>`;
  }),
  'device-memory': deviceWidget('Equipo', (el, d) => {
    el.innerHTML = `${head('▦', 'Equipo')}
      <div class="big mid">${d.memoryGB ? `${d.memoryGB} GB` : '—'}</div>
      <div class="sub">${d.memoryGB ? t('Memoria del equipo') : t('Memoria no disponible en este navegador')}<br>${d.cores ? t('{n} núcleos', { n: d.cores }) : t('Núcleos no disponibles')}</div>`;
  }),
  storage: deviceWidget('Almacenamiento', (el, d) => {
    if (!d.storage) return noData(el, '◉', 'Almacenamiento', 'El almacenamiento');
    meter(el, '◉', 'Almacenamiento', d.storage.percent,
      t('De esta app · {usado} de {total}', { usado: gb(d.storage.usage), total: gb(d.storage.quota) }));
  }),
  screen: deviceWidget('Pantalla', (el, d) => {
    const land = String(d.orientation).startsWith('landscape');
    el.innerHTML = `${head('▯', 'Pantalla')}
      <div class="big mid">${d.screen ? `${d.screen.w}×${d.screen.h}` : '—'}</div>
      <div class="sub">${land ? t('Horizontal') : t('Vertical')}${d.dpr ? ` · ${t('densidad {n}x', { n: d.dpr })}` : ''}<br>${t('Ventana')} ${d.viewport ? `${d.viewport.w}×${d.viewport.h}` : '—'}</div>`;
  }),
  'device-system': deviceWidget('Sistema', (el, d) => {
    el.innerHTML = `${head('⬢', 'Sistema')}
      <div class="big mid">${esc(d.model || d.platform || '—')}</div>
      <div class="sub">${esc([d.platform, d.language, d.timezone].filter(Boolean).join(' · ') || t('No disponible en este navegador'))}</div>`;
  }),
  cpu: statWidget((el, s, src, ctx) => meter(el, '▦', `CPU · ${src}`, s?.cpu.percent,
    t('{n} núcleos', { n: s?.cpu.cores ?? '—' }),
    { spark: sparkFor(ctx, 'cpu', t('Historial de CPU')) })),
  ram: statWidget((el, s, src, ctx) => meter(el, '▤', `RAM · ${src}`, s?.ram.usedPercent,
    t('{usado} de {total}', { usado: gb(s ? s.ram.total - s.ram.free : null), total: gb(s?.ram.total) }),
    { spark: sparkFor(ctx, 'ram', t('Historial de RAM')) })),
  disk: statWidget((el, s, src) => meter(el, '◉', `${t('Disco')} · ${src}`, s?.disk?.usedPercent,
    t('Libre {libre} de {total}', { libre: gb(s?.disk?.free), total: gb(s?.disk?.total) }))),
  network: statWidget((el, s, src, ctx) => {
    const ip = s?.network.addresses?.[0]?.address || '—';
    const rx = historySeries(historyOf(ctx), 'rx').map((x) => x.value);
    const tx = historySeries(historyOf(ctx), 'tx').map((x) => x.value);
    el.innerHTML = `${head('⇅', `${t('Red')} · ${src}`)}<div class="big mid">${esc(ip)}</div>
      <div class="sub">↓ ${rate(s?.network.rxRate)}<br>↑ ${rate(s?.network.txRate)}</div>
      ${rx.length >= 2 ? sparklineSvg([rx, tx], { label: t('Historial de red') }) : ''}`;
  }),
  system: statWidget((el, s, src) => {
    el.innerHTML = `${head('⬢', `${t('Sistema')} · ${src}`)}<div class="big mid">${esc(s?.system.hostname || '—')}</div>
      <div class="sub">${esc(s?.system.platform || '')} ${esc(s?.system.release || '')}<br>${t('Encendido {tiempo}', { tiempo: dur(s?.system.uptimeSec) })}${s?.temperature ? ` · ${s.temperature.celsius} °C` : ''}</div>`;
  }),
  processes: statWidget((el, s, src) => {
    const rows = (s?.processes || []).slice(0, 6).map((p) =>
      `<tr><td>${esc(p.name)}</td><td>${p.cpu != null ? p.cpu.toFixed(1) + '%' : gb(p.mem)}</td></tr>`).join('');
    el.innerHTML = `${head('☰', `${t('Procesos')} · ${src}`)}<table>${rows || `<tr><td>${t('Sin datos')}</td><td></td></tr>`}</table>`;
  }),
  notes: {
    mount(el, ctx) {
      const key = scopedStorageKey(ctx, `notes-${ctx.id}`);
      el.innerHTML = `${head('✎', 'Notas')}<textarea placeholder="${t('Escribí acá…')}">${esc(localStorage.getItem(key) || '')}</textarea>`;
      el.querySelector('textarea').addEventListener('input', (e) => localStorage.setItem(key, e.target.value));
    },
  },
  checklist: {
    mount(el, ctx) {
      const key = scopedStorageKey(ctx, `check-${ctx.id}`);
      let items = [];
      try { items = JSON.parse(localStorage.getItem(key) || '[]'); } catch { items = []; }
      const save = () => localStorage.setItem(key, JSON.stringify(items));
      const draw = () => {
        el.innerHTML = `${head('✓', 'Tareas')}<div class="check-list">` + items.map((it, i) =>
          `<label class="check-item ${it.done ? 'done' : ''}"><input type="checkbox" data-i="${i}" ${it.done ? 'checked' : ''}><span>${esc(it.text)}</span></label>`).join('')
          + `</div><div class="check-add"><input placeholder="${t('Nueva tarea…')}" aria-label="${t('Nueva tarea')}"><button data-add aria-label="${t('Agregar')}">+</button></div>`;
        el.querySelectorAll('input[type=checkbox]').forEach((c) => c.addEventListener('change', () => {
          items[Number(c.dataset.i)].done = c.checked; save(); draw();
        }));
        const input = el.querySelector('.check-add input');
        const add = () => { if (input.value.trim()) { items.push({ text: input.value.trim(), done: false }); save(); draw(); } };
        el.querySelector('[data-add]').addEventListener('click', add);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
      };
      draw();
    },
  },
  pomodoro: {
    mount(el) {
      let left = 25 * 60, running = false, mode = 'Enfoque'; // clave i18n, se traduce al mostrar
      const draw = () => {
        el.innerHTML = `${head('◐', `Pomodoro · ${t(mode)}`)}
          <div class="big mid">${mmss(left)}</div>
          <div class="btn-row"><button data-t>${running ? t('Pausar') : t('Iniciar')}</button><button data-r>${t('Reiniciar')}</button></div>`;
        el.querySelector('[data-t]').onclick = () => { running = !running; draw(); };
        el.querySelector('[data-r]').onclick = () => { running = false; mode = 'Enfoque'; left = 25 * 60; draw(); };
      };
      const unsub = subscribeTick(() => {
        if (!running) return;
        if (--left <= 0) {
          running = false;
          mode = mode === 'Enfoque' ? 'Descanso' : 'Enfoque';
          left = (mode === 'Enfoque' ? 25 : 5) * 60;
          navigator.vibrate?.([200, 100, 200]);
        }
        draw();
      });
      draw();
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  shortcut: {
    mount(el, ctx) {
      el.innerHTML = `${head('↗', 'Atajo')}<button class="big-btn">${esc(ctx.props.label || ctx.props.url || t('Abrir'))}</button>
        <div class="sub">${t('Abre en la PC')}</div>`;
      el.querySelector('button').onclick = () => openShortcutOnPc(ctx, ctx.props.url, 'atajo-web');
    },
  },
  action: {
    mount(el, ctx) {
      el.innerHTML = `${head('▶', 'Acción')}<button class="big-btn">${esc(ctx.props.label || ctx.props.actionId || t('Ejecutar'))}</button>`;
      el.querySelector('button').onclick = async () => {
        if (!ctx.props.actionId) return ctx.toast(`✗ ${t('Elegí la acción en el editor')}`);
        const r = await runPcButton(ctx, ctx.props.actionId);
        if (r.cancelled) return;
        ctx.toast(r.ok ? `✓ ${r.label || t('Hecho')}` : `✗ ${r.error || t('No se pudo')}`);
      };
    },
  },
  media: {
    mount(el, ctx) {
      el.innerHTML = `${head('♪', 'Media y volumen')}<div class="media-row">
        <button data-m="prev" aria-label="${t('Anterior')}">⏮</button>
        <button data-m="play-pause" aria-label="Play/Pausa">⏯</button>
        <button data-m="next" aria-label="${t('Siguiente')}">⏭</button>
        <button data-m="vol-down" aria-label="${t('Bajar volumen')}">−</button>
        <button data-m="mute" aria-label="${t('Silenciar')}">✕</button>
        <button data-m="vol-up" aria-label="${t('Subir volumen')}">+</button></div>`;
      el.querySelectorAll('[data-m]').forEach((b) => b.onclick = async () => {
        const r = await ctx.api(`/api/media/${b.dataset.m}`, { method: 'POST' });
        if (!r.ok) ctx.toast(`✗ ${r.error}`);
      });
    },
  },
  webhook: {
    mount(el, ctx) {
      const u = (c) => {
        const entry = c.webhooks?.[ctx.props.name];
        const value = entry ? (typeof entry.value === 'object' ? JSON.stringify(entry.value) : String(entry.value)) : '—';
        el.innerHTML = `${head('⇥', ctx.props.label || ctx.props.name || 'Webhook')}
          <div class="big mid">${esc(value)}</div>
          <div class="sub">${entry ? t('Actualizado {hora}', { hora: new Date(entry.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }) : t('Esperando datos…')}</div>`;
      };
      u(ctx);
      return u;
    },
  },
  text: {
    mount(el, ctx) {
      el.innerHTML = `${head('T', ctx.props.label || t('Texto'))}<div class="text-body">${esc(ctx.props.text || '')}</div>`;
    },
  },
  // ---- Este dispositivo (extra) ----
  ping: {
    mount(el, ctx) {
      let alive = true;
      const render = async () => {
        const t0 = performance.now();
        try {
          await fetch('/api/health', { cache: 'no-store' });
          const ms = Math.round(performance.now() - t0);
          if (alive) el.innerHTML = `${head('◎', 'Ping')}<div class="big mid">${ms}<small> ms</small></div><div class="sub">${t('Hasta el agente Deck KNJ')}</div>`;
        } catch {
          if (alive) el.innerHTML = `${head('◎', 'Ping')}<div class="big mid">—</div><div class="sub">${t('Sin conexión con el agente')}</div>`;
        }
      };
      render();
      const unsub = subscribeTick((n) => { if (n % 5 === 0) render(); });
      return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
    },
  },
  orientation: deviceWidget('Orientación', (el, d) => {
    const land = String(d.orientation).startsWith('landscape');
    const angle = globalThis.screen?.orientation?.angle;
    el.innerHTML = `${head('⟳', 'Orientación')}<div class="big mid">${land ? t('Horizontal') : t('Vertical')}</div>
      <div class="sub">${angle != null ? `${t('Ángulo {n}°', { n: angle })} · ` : ''}${d.viewport ? `${d.viewport.w}×${d.viewport.h}` : ''}</div>`;
  }),
  geolocation: {
    mount(el, ctx) {
      const draw = (big, sub, btn) => {
        el.innerHTML = `${head('⌖', 'Ubicación')}<div class="big mid">${esc(big)}</div><div class="sub">${esc(sub)}</div>${btn ? `<div class="btn-row"><button data-g>${t('Obtener ubicación')}</button></div>` : ''}`;
        const b = el.querySelector('[data-g]');
        if (b) b.onclick = () => {
          if (!navigator.geolocation) return draw('—', t('GPS no disponible en este navegador'));
          draw('…', t('Buscando señal GPS…'));
          navigator.geolocation.getCurrentPosition(
            (pos) => draw(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
              `${t('Precisión ±{n} m', { n: Math.round(pos.coords.accuracy) })} · ${new Date(pos.timestamp).toLocaleTimeString(locale())}`, true),
            (err) => draw('—', err.code === 1 ? t('Permiso denegado en este dispositivo') : t('No se pudo obtener la ubicación'), true),
            { timeout: 10000 });
        };
      };
      draw('GPS', t('Tocá para ver tus coordenadas'), true);
    },
  },
  'wake-lock': {
    mount(el, ctx) {
      let lock = null;
      const draw = () => {
        el.innerHTML = `${head('☀', 'Pantalla')}<button class="big-btn">${lock ? `☀ ${t('Encendida')}` : t('Mantener encendida')}</button>
          <div class="sub">${'wakeLock' in navigator ? t('Wake Lock de este dispositivo') : t('No disponible en este navegador')}</div>`;
        el.querySelector('button').onclick = async () => {
          try {
            if (lock) { await lock.release(); lock = null; }
            else lock = await navigator.wakeLock.request('screen');
          } catch { ctx.toast(`✗ ${t('No se pudo mantener la pantalla')}`); }
          draw();
        };
      };
      draw();
      return Object.assign(() => {}, { stop: () => lock?.release?.().catch(() => {}) });
    },
  },
  fullscreen: buttonWidget('⛶', 'Pantalla completa', '⛶ Alternar', async (ctx) => { // t() en buttonWidget
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { ctx.toast(`✗ ${t('Pantalla completa no disponible')}`); }
  }),
  vibrate: buttonWidget('≋', 'Vibrar', '≋ Vibrar', (ctx) => {
    if (!navigator.vibrate?.([120, 60, 120])) ctx.toast(`✗ ${t('Vibración no disponible en este dispositivo')}`);
  }),
  torch: {
    mount(el, ctx) {
      let stream = null, track = null, on = false;
      const draw = () => {
        el.innerHTML = `${head('✦', 'Linterna')}<button class="big-btn">${on ? `✦ ${t('Apagar')}` : `✦ ${t('Encender')}`}</button>
          <div class="sub">${t('Cámara trasera de este dispositivo')}</div>`;
        el.querySelector('button').onclick = async () => {
          try {
            if (!track) {
              stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
              track = stream.getVideoTracks()[0];
              if (!track.getCapabilities?.().torch) throw new Error('sin torch');
            }
            on = !on;
            await track.applyConstraints({ advanced: [{ torch: on }] });
            if (!on) { stream.getTracks().forEach((t) => t.stop()); stream = track = null; }
          } catch {
            on = false;
            stream?.getTracks().forEach((t) => t.stop()); stream = track = null;
            ctx.toast(`✗ ${t('Linterna no disponible en este navegador/dispositivo')}`);
          }
          draw();
        };
      };
      draw();
      return Object.assign(() => {}, { stop: () => stream?.getTracks().forEach((t) => t.stop()) });
    },
  },
  'session-time': {
    mount(el) {
      const start = Date.now();
      const draw = () => {
        const sec = Math.floor((Date.now() - start) / 1000);
        el.innerHTML = `${head('◔', 'Sesión')}<div class="big mid">${sec >= 3600 ? `${Math.floor(sec / 3600)} h ${mmss(sec % 3600)}` : mmss(sec)}</div><div class="sub">${t('Panel abierto en este dispositivo')}</div>`;
      };
      draw();
      const unsub = subscribeTick(draw);
      return Object.assign(draw, { stop: unsub });
    },
  },
  // ---- Esta PC / Servidor (extra) ----
  temperature: statWidget((el, s, src) => {
    const temp = s?.temperature?.celsius;
    el.innerHTML = `${head('♨', `${t('Temperatura')} · ${src}`)}<div class="big mid">${temp != null ? `${temp}<small> °C</small>` : '—'}</div>
      <div class="sub">${temp != null ? t('Sensor del equipo') : t('Este equipo no expone temperatura')}</div>`;
  }),
  gpu: statWidget((el, s, src) => {
    const g = s?.gpu;
    if (!g) {
      el.innerHTML = `${head('▩', `GPU · ${src}`)}<div class="big mid">—</div><div class="sub">${t('Sin GPU NVIDIA detectada (nvidia-smi)')}</div>`;
      return;
    }
    meter(el, '▩', `GPU · ${src}`, g.percent,
      `${g.name} · ${g.memUsedMB ?? '—'}/${g.memTotalMB ?? '—'} MB${g.temperatureC != null ? ` · ${g.temperatureC} °C` : ''}`);
  }),
  'pc-battery': statWidget((el, s, src, ctx) => {
    const b = s?.pcBattery;
    if (!b) {
      el.innerHTML = `${head('▭', `${t('Batería PC')} · ${src}`)}<div class="big mid">—</div><div class="sub">${t('Este equipo no reporta batería')}</div>`;
      return;
    }
    meter(el, '▭', `${t('Batería PC')} · ${src}`, b.percent,
      b.charging ? t('Cargando / conectada') : t('Descargando'),
      { invert: true, spark: sparkFor(ctx, 'battery', t('Historial de batería')) });
  }),
  load: statWidget((el, s, src) => {
    const l = s?.system.load || [];
    el.innerHTML = `${head('≣', `${t('Carga')} · ${src}`)}<div class="big mid">${l[0] ?? '—'}</div>
      <div class="sub">1 min · ${l[1] ?? '—'} 5 min · ${l[2] ?? '—'} 15 min</div>`;
  }),
  uptime: statWidget((el, s, src) => {
    el.innerHTML = `${head('◔', `Uptime · ${src}`)}<div class="big mid">${dur(s?.system.uptimeSec)}</div>
      <div class="sub">${esc(t('{equipo} encendido', { equipo: s?.system.hostname || '' }))}</div>`;
  }),
  'top-process': statWidget((el, s, src) => {
    const p = s?.processes?.[0];
    el.innerHTML = `${head('▲', `${t('Proceso principal')} · ${src}`)}<div class="big mid">${esc(p?.name || '—')}</div>
      <div class="sub">${p ? (p.cpu != null ? `CPU ${p.cpu.toFixed(1)}%` : `${t('Memoria')} ${gb(p.mem)}`) : t('Sin datos de procesos')}</div>`;
  }),
  traffic: statWidget((el, s, src, ctx) => {
    const rx = historySeries(historyOf(ctx), 'rx').map((x) => x.value);
    const tx = historySeries(historyOf(ctx), 'tx').map((x) => x.value);
    el.innerHTML = `${head('⇅', `${t('Tráfico')} · ${src}`)}<div class="big mid">↓ ${rate(s?.network.rxRate)}</div>
      <div class="sub">↑ ${rate(s?.network.txRate)} · ${esc(s?.network.addresses?.[0]?.address || '')}</div>
      ${rx.length >= 2 ? sparklineSvg([rx, tx], { label: t('Historial de red') }) : ''}`;
  }),
  'cpu-model': statWidget((el, s, src) => {
    el.innerHTML = `${head('▦', `${t('Procesador')} · ${src}`)}<div class="big mid">${t('{n} núcleos', { n: s?.cpu.cores ?? '—' })}</div>
      <div class="sub">${esc(s?.cpu.model || t('Modelo no disponible'))}</div>`;
  }),
  // ---- Tiempo ----
  date: {
    mount(el) {
      const draw = () => {
        const d = new Date();
        const start = new Date(d.getFullYear(), 0, 1);
        const week = Math.ceil(((d - start) / 86400000 + start.getDay() + 1) / 7);
        el.innerHTML = `${head('▦', 'Fecha')}<div class="big mid">${d.getDate()} ${esc(d.toLocaleDateString(locale(), { month: 'short' }))}</div>
          <div class="sub">${esc(d.toLocaleDateString(locale(), { weekday: 'long' }))} · ${t('semana {n}', { n: week })}</div>`;
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 60 === 0) draw(); });
      return Object.assign(draw, { stop: unsub });
    },
  },
  stopwatch: {
    mount(el) {
      let startAt = null, acc = 0, laps = [];
      const elapsed = () => acc + (startAt ? Date.now() - startAt : 0);
      const fmt = (ms) => `${mmss(Math.floor(ms / 1000))}.${Math.floor(ms % 1000 / 100)}`;
      const draw = () => {
        el.innerHTML = `${head('◷', 'Cronómetro')}<div class="big mid">${fmt(elapsed())}</div>
          <div class="sub">${laps.length ? `${t('Vueltas')}: ${laps.slice(-3).map(fmt).join(' · ')}` : t('Sin vueltas')}</div>
          <div class="btn-row"><button data-t>${startAt ? t('Pausar') : t('Iniciar')}</button><button data-l>${t('Vuelta')}</button><button data-r>↺</button></div>`;
        el.querySelector('[data-t]').onclick = () => {
          if (startAt) { acc = elapsed(); startAt = null; } else startAt = Date.now();
          draw();
        };
        el.querySelector('[data-l]').onclick = () => { if (elapsed() > 0) laps.push(elapsed()); draw(); };
        el.querySelector('[data-r]').onclick = () => { startAt = null; acc = 0; laps = []; draw(); };
      };
      draw();
      const unsub = subscribeTick(() => { if (startAt) draw(); });
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  timer: {
    mount(el, ctx) {
      const total = Math.max(1, Math.round(num(ctx.props.minutes, 10) * 60));
      let left = total, running = false;
      const draw = () => {
        el.innerHTML = `${head('◐', 'Temporizador')}<div class="big mid">${mmss(left)}</div>
          <div class="bar"><i style="width:${Math.round(left / total * 100)}%"></i></div>
          <div class="btn-row"><button data-t>${running ? t('Pausar') : t('Iniciar')}</button><button data-r>${t('Reiniciar')}</button></div>`;
        el.querySelector('[data-t]').onclick = () => { running = !running; draw(); };
        el.querySelector('[data-r]').onclick = () => { running = false; left = total; draw(); };
      };
      const unsub = subscribeTick(() => {
        if (!running) return;
        if (--left <= 0) {
          left = 0; running = false;
          navigator.vibrate?.([300, 100, 300, 100, 300]);
          ctx.toast(`⏰ ${t('Temporizador terminado')}`);
        }
        draw();
      });
      draw();
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  countdown: {
    mount(el, ctx) {
      const draw = () => {
        const target = new Date(`${ctx.props.date || '2027-01-01'}T00:00:00`);
        const diff = target - Date.now();
        const label = ctx.props.label || t('Cuenta regresiva');
        if (Number.isNaN(target.getTime())) {
          el.innerHTML = `${head('⌛', label)}<div class="big mid">—</div><div class="sub">${t('Fecha inválida: usá AAAA-MM-DD')}</div>`;
          return;
        }
        if (diff <= 0) {
          el.innerHTML = `${head('⌛', label)}<div class="big mid">${t('¡Llegó!')}</div><div class="sub">${target.toLocaleDateString(locale())}</div>`;
          return;
        }
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor(diff % 86400000 / 3600000);
        el.innerHTML = `${head('⌛', label)}<div class="big mid">${days}<small> ${t('días')}</small></div>
          <div class="sub">${t('y {n} h', { n: hours })} · ${target.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })}</div>`;
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 60 === 0) draw(); });
      return Object.assign(draw, { stop: unsub });
    },
  },
  'world-clock': {
    mount(el, ctx) {
      const draw = () => {
        const tz = ctx.props.timezone || 'Europe/Madrid';
        try {
          const time = new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', timeZone: tz });
          const day = new Date().toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });
          el.innerHTML = `${head('◎', ctx.props.label || tz)}<div class="big mid">${time}</div><div class="sub">${esc(day)} · ${esc(tz)}</div>`;
        } catch {
          el.innerHTML = `${head('◎', 'Hora mundial')}<div class="big mid">—</div><div class="sub">${esc(t('Zona horaria inválida: {tz}', { tz }))}</div>`;
        }
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 20 === 0) draw(); });
      return Object.assign(draw, { stop: unsub });
    },
  },
  calendar: {
    mount(el) {
      const d = new Date();
      const year = d.getFullYear(), month = d.getMonth();
      const first = new Date(year, month, 1);
      const startDay = (first.getDay() + 6) % 7; // lunes primero
      const days = new Date(year, month + 1, 0).getDate();
      let cells = weekdayLetters().map((x) => `<span class="cal-dow">${esc(x)}</span>`).join('');
      for (let i = 0; i < startDay; i++) cells += '<span></span>';
      for (let day = 1; day <= days; day++) {
        cells += `<span class="${day === d.getDate() ? 'cal-today' : ''}">${day}</span>`;
      }
      el.innerHTML = `${head('▦', d.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }))}
        <div class="cal-grid">${cells}</div>`;
    },
  },
  'year-progress': {
    mount(el) {
      const d = new Date();
      const start = new Date(d.getFullYear(), 0, 1);
      const end = new Date(d.getFullYear() + 1, 0, 1);
      const percent = Math.round((d - start) / (end - start) * 100);
      const left = Math.ceil((end - d) / 86400000);
      meter(el, '▰', t('Año {n}', { n: d.getFullYear() }), percent, t('Quedan {n} días', { n: left }));
    },
  },
  // ---- Productividad ----
  habits: {
    mount(el, ctx) {
      const items = String(ctx.props.items || t('Entrenar,Leer,Sin azúcar'))
        .split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6);
      const now = new Date();
      const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
      const weekKey = monday.toISOString().slice(0, 10);
      const key = scopedStorageKey(ctx, `habits-${ctx.id}-${weekKey}`);
      let state = {};
      try { state = JSON.parse(localStorage.getItem(key) || '{}'); } catch { state = {}; }
      const today = (now.getDay() + 6) % 7;
      const draw = () => {
        const rows = items.map((item, i) => {
          const days = state[i] || [];
          const dots = [0, 1, 2, 3, 4, 5, 6].map((day) =>
            `<button class="habit-dot ${days.includes(day) ? 'on' : ''} ${day === today ? 'today' : ''}" data-h="${i}" data-d="${day}" aria-label="${esc(item)} ${t('día {n}', { n: day + 1 })}">${esc(weekdayLetters()[day])}</button>`).join('');
          return `<div class="habit-row"><span>${esc(item)}</span><div class="habit-dots">${dots}</div></div>`;
        }).join('');
        el.innerHTML = `${head('✓', 'Hábitos')}<div class="habits">${rows}</div>
          <div class="sub">${t('Semana del {fecha}', { fecha: monday.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) })}</div>`;
        el.querySelectorAll('[data-h]').forEach((b) => b.onclick = () => {
          const i = b.dataset.h, day = Number(b.dataset.d);
          state[i] = state[i] || [];
          state[i] = state[i].includes(day) ? state[i].filter((x) => x !== day) : [...state[i], day];
          localStorage.setItem(key, JSON.stringify(state));
          draw();
        });
      };
      draw();
    },
  },
  counter: {
    mount(el, ctx) {
      const key = scopedStorageKey(ctx, `counter-${ctx.id}`);
      let value = Number(localStorage.getItem(key) || 0) || 0;
      const draw = () => {
        el.innerHTML = `${head('＋', ctx.props.label || t('Contador'))}<div class="big mid">${value}</div>
          <div class="btn-row"><button data-c="-1">−</button><button data-c="0">↺</button><button data-c="1">+</button></div>`;
        el.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => {
          value = b.dataset.c === '0' ? 0 : value + Number(b.dataset.c);
          localStorage.setItem(key, String(value));
          draw();
        });
      };
      draw();
    },
  },
  dice: {
    mount(el) {
      const faces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
      let value = null;
      const draw = () => {
        el.innerHTML = `${head('⚄', 'Dado')}<button class="big-btn dice-btn">${value ? faces[value - 1] : `⚄ ${t('Tirar')}`}</button>
          <div class="sub">${value ? t('Salió {n} · tocá para tirar de nuevo', { n: value }) : t('Tocá para tirar')}</div>`;
        el.querySelector('button').onclick = () => {
          value = 1 + Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * 6);
          navigator.vibrate?.(40);
          draw();
        };
      };
      draw();
    },
  },
  coin: {
    mount(el) {
      let value = null;
      const draw = () => {
        el.innerHTML = `${head('◍', 'Moneda')}<button class="big-btn">${value ? t(value) : `◍ ${t('Tirar')}`}</button>
          <div class="sub">${value ? t('Tocá para tirar de nuevo') : t('Cara o cruz')}</div>`;
        el.querySelector('button').onclick = () => {
          value = crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'Cara' : 'Cruz';
          navigator.vibrate?.(40);
          draw();
        };
      };
      draw();
    },
  },
  calculator: {
    mount(el) {
      let expr = '';
      const draw = (result) => {
        el.innerHTML = `${head('＝', 'Calculadora')}
          <div class="calc-display">${esc(result ?? (expr || '0'))}</div>
          <div class="calc-grid">${['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '=', '+']
            .map((k) => `<button data-k="${k}">${k}</button>`).join('')}
            <button data-k="C" class="calc-clear">C</button></div>`;
        el.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => {
          const k = b.dataset.k;
          if (k === 'C') { expr = ''; draw(); return; }
          if (k === '=') {
            // Solo dígitos y operadores: nada de eval sobre texto libre.
            const safe = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
            if (!/^[\d+\-*/.() ]+$/.test(safe) || !safe.trim()) { draw(t('Error')); expr = ''; return; }
            try {
              const value = Function(`"use strict"; return (${safe})`)();
              expr = Number.isFinite(value) ? String(Math.round(value * 1e10) / 1e10) : '';
              draw(expr || t('Error'));
            } catch { expr = ''; draw(t('Error')); }
            return;
          }
          expr = (expr + k).slice(0, 24);
          draw();
        });
      };
      draw();
    },
  },
  converter: {
    mount(el) {
      const units = [
        ['km → millas', (v) => v * 0.621371], ['millas → km', (v) => v / 0.621371],
        ['kg → libras', (v) => v * 2.20462], ['libras → kg', (v) => v / 2.20462],
        ['°C → °F', (v) => v * 9 / 5 + 32], ['°F → °C', (v) => (v - 32) * 5 / 9],
        ['MB → GB', (v) => v / 1024], ['GB → MB', (v) => v * 1024],
        ['cm → pulgadas', (v) => v / 2.54], ['pulgadas → cm', (v) => v * 2.54],
      ];
      let sel = 0, value = '1';
      const draw = () => {
        const result = units[sel][1](num(value, 0));
        el.innerHTML = `${head('⇄', 'Conversor')}
          <div class="conv-row"><input inputmode="decimal" value="${esc(value)}" aria-label="${t('Valor')}">
          <select aria-label="${t('Conversión')}">${units.map(([label], i) =>
            `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(t(label))}</option>`).join('')}</select></div>
          <div class="big mid">${esc(String(Math.round(result * 10000) / 10000))}</div>`;
        const input = el.querySelector('input');
        input.oninput = () => { value = input.value; const pos = input.selectionStart; draw();
          const next = el.querySelector('input'); next.focus(); next.setSelectionRange(pos, pos); };
        el.querySelector('select').onchange = (e) => { sel = Number(e.target.value); draw(); };
      };
      draw();
    },
  },
  'password-gen': {
    mount(el, ctx) {
      let value = '';
      const draw = () => {
        el.innerHTML = `${head('⚿', 'Contraseña segura')}
          <div class="mono-box">${esc(value || t('Tocá generar'))}</div>
          <div class="btn-row"><button data-g>${t('Generar')}</button><button data-c ${value ? '' : 'disabled'}>${t('Copiar')}</button></div>`;
        el.querySelector('[data-g]').onclick = () => {
          const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*?';
          const bytes = crypto.getRandomValues(new Uint8Array(18));
          value = [...bytes].map((b) => chars[b % chars.length]).join('');
          draw();
        };
        const copy = el.querySelector('[data-c]');
        if (copy) copy.onclick = async () => {
          try { await navigator.clipboard.writeText(value); ctx.toast(`✓ ${t('Contraseña copiada')}`); }
          catch { ctx.toast(`✗ ${t('No se pudo copiar')}`); }
        };
      };
      draw();
    },
  },
  'uuid-gen': {
    mount(el, ctx) {
      let value = '';
      const draw = () => {
        el.innerHTML = `${head('№', 'UUID')}
          <div class="mono-box">${esc(value || t('Tocá generar'))}</div>
          <div class="btn-row"><button data-g>${t('Generar')}</button><button data-c ${value ? '' : 'disabled'}>${t('Copiar')}</button></div>`;
        el.querySelector('[data-g]').onclick = () => { value = crypto.randomUUID(); draw(); };
        const copy = el.querySelector('[data-c]');
        if (copy) copy.onclick = async () => {
          try { await navigator.clipboard.writeText(value); ctx.toast(`✓ ${t('UUID copiado')}`); }
          catch { ctx.toast(`✗ ${t('No se pudo copiar')}`); }
        };
      };
      draw();
    },
  },
  'qr-code': asyncWidget('▞', 'QR', async (ctx) => {
    const text = ctx.props.text || 'https://tuweb.knjpro.site';
    const r = await ctx.api(`/api/qr?text=${encodeURIComponent(text)}`);
    if (!r.ok) throw new Error(r.error || t('No se pudo generar'));
    return `${head('▞', ctx.props.label || 'QR')}<div class="qr-widget">${r.svg}</div>
      <div class="sub">${esc(text)}</div>`;
  }, 3600),
  image: {
    mount(el, ctx) {
      el.innerHTML = `${head('▧', ctx.props.label || t('Imagen'))}
        ${ctx.props.url ? `<img class="widget-img" src="${esc(ctx.props.url)}" alt="${esc(ctx.props.label || t('Imagen'))}" loading="lazy">`
          : `<div class="sub">${t('Configurá la URL de la imagen en el editor.')}</div>`}`;
      const img = el.querySelector('img');
      if (img) img.onerror = () => { img.replaceWith(Object.assign(document.createElement('div'),
        { className: 'sub', textContent: t('No se pudo cargar la imagen.') })); };
    },
  },
  // ---- Web y datos (APIs públicas sin clave) ----
  weather: asyncWidget('☁', 'Clima', async (ctx) => {
    const lat = num(ctx.props.lat, -30.9053), lon = num(ctx.props.lon, -55.5508);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
      + '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m'
      + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1';
    const d = await proxyJson(ctx, url, 15 * 60000);
    const codes = { 0: 'Despejado', 1: 'Mayormente despejado', 2: 'Parcialmente nublado', 3: 'Nublado',
      45: 'Niebla', 48: 'Niebla', 51: 'Llovizna', 53: 'Llovizna', 55: 'Llovizna',
      61: 'Lluvia leve', 63: 'Lluvia', 65: 'Lluvia fuerte', 71: 'Nieve', 73: 'Nieve', 75: 'Nieve',
      80: 'Chaparrones', 81: 'Chaparrones', 82: 'Chaparrones fuertes', 95: 'Tormenta', 96: 'Tormenta', 99: 'Tormenta' };
    const c = d.current || {}, daily = d.daily || {};
    return `${head('☁', `${t('Clima')} · ${ctx.props.label || 'Rivera'}`)}
      <div class="big">${Math.round(c.temperature_2m)}<small> °C</small></div>
      <div class="sub">${esc(codes[c.weather_code] ? t(codes[c.weather_code]) : '—')} · ${t('máx')} ${Math.round(daily.temperature_2m_max?.[0])}° ${t('mín')} ${Math.round(daily.temperature_2m_min?.[0])}°<br>
      ${t('Humedad')} ${c.relative_humidity_2m}% · ${t('viento')} ${Math.round(c.wind_speed_10m)} km/h · ${t('lluvia')} ${daily.precipitation_probability_max?.[0] ?? '—'}%</div>`;
  }, 900),
  crypto: asyncWidget('₿', 'Cripto', async (ctx) => {
    const coin = (ctx.props.coin || 'bitcoin').toLowerCase().replace(/[^a-z0-9-]/g, '');
    const d = await proxyJson(ctx, `https://api.coingecko.com/api/v3/simple/price?ids=${coin}&vs_currencies=usd&include_24hr_change=true`, 5 * 60000);
    const entry = d[coin];
    if (!entry) throw new Error(t('moneda desconocida: {coin}', { coin }));
    const change = entry.usd_24h_change;
    return `${head('₿', coin)}<div class="big mid">US$ ${entry.usd.toLocaleString(locale(), { maximumFractionDigits: entry.usd < 1 ? 4 : 0 })}</div>
      <div class="sub">${change != null ? `${change >= 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(1)}% ${t('en 24 h')}` : ''} · CoinGecko</div>`;
  }, 300),
  fx: asyncWidget('$', 'Cotización', async (ctx) => {
    const from = (ctx.props.from || 'USD').toUpperCase().replace(/[^A-Z]/g, '');
    const to = (ctx.props.to || 'UYU').toUpperCase().replace(/[^A-Z]/g, '');
    const d = await proxyJson(ctx, `https://open.er-api.com/v6/latest/${from}`, 60 * 60000);
    const rateValue = d.rates?.[to];
    if (!rateValue) throw new Error(t('moneda desconocida: {coin}', { coin: to }));
    return `${head('$', `${from} → ${to}`)}<div class="big mid">${rateValue.toLocaleString(locale(), { maximumFractionDigits: 2 })}</div>
      <div class="sub">1 ${from} = ${rateValue} ${to} · ${esc((d.time_last_update_utc || '').slice(0, 16))}</div>`;
  }, 1800),
  rss: asyncWidget('☰', 'Titulares', async (ctx) => {
    const url = ctx.props.url || 'https://feeds.bbci.co.uk/mundo/rss.xml';
    const r = await proxyGet(ctx, url);
    const titles = [...String(r.body || '').matchAll(/<item[\s>][\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, '').trim()).filter(Boolean).slice(0, 5);
    const atom = titles.length ? titles
      : [...String(r.body || '').matchAll(/<entry[\s>][\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/g)]
        .map((m) => m[1].replace(/<[^>]+>/g, '').trim()).filter(Boolean).slice(0, 5);
    if (!atom.length) throw new Error(t('el feed no trajo titulares'));
    return `${head('☰', ctx.props.label || t('Titulares'))}
      <div class="rss-list">${atom.map((t) => `<p>${esc(t)}</p>`).join('')}</div>`;
  }, 900),
  'site-status': asyncWidget('●', 'Estado', async (ctx) => {
    const url = ctx.props.url || 'https://tuweb.knjpro.site';
    const r = await ctx.api(`/api/proxy?url=${encodeURIComponent(url)}`);
    const up = r && r.status != null && r.status < 500;
    return `${head('●', ctx.props.label || url)}
      <div class="big mid ${up ? 'ok-text' : 'bad-text'}">● ${up ? t('En línea') : t('Caído')}</div>
      <div class="sub">${r?.status ? `HTTP ${r.status} · ` : ''}${r?.ms != null ? `${r.ms} ms` : t('sin respuesta')} · ${esc(url.replace(/^https?:\/\//, ''))}</div>`;
  }, 120),
  'github-repo': asyncWidget('⑂', 'GitHub', async (ctx) => {
    const repo = (ctx.props.repo || 'jm181987/deck_knj').replace(/[^a-zA-Z0-9_.\/-]/g, '');
    const d = await proxyJson(ctx, `https://api.github.com/repos/${repo}`, 15 * 60000);
    return `${head('⑂', d.full_name || repo)}
      <div class="big mid">★ ${d.stargazers_count ?? '—'}</div>
      <div class="sub">${t('{n} issues abiertas · push {fecha}', { n: d.open_issues_count ?? '—', fecha: new Date(d.pushed_at).toLocaleDateString(locale()) })}<br>${esc(d.description || '')}</div>`;
  }, 900),
  // ---- Control (extra) ----
  macro: {
    mount(el, ctx) {
      el.innerHTML = `${head('≫', 'Macro')}<button class="big-btn">${esc(ctx.props.label || t('Ejecutar macro'))}</button>
        <div class="sub">${esc(ctx.props.actionIds || t('Elegí las acciones en el editor'))}</div>`;
      el.querySelector('button').onclick = async () => {
        const ids = String(ctx.props.actionIds || '').split(',').map((x) => x.trim()).filter(Boolean);
        if (!ids.length) return ctx.toast(`✗ ${t('Macro sin acciones configuradas')}`);
        // Una sola confirmación si la macro incluye suspender/apagar/reiniciar.
        const catalog = await pcCatalog(ctx);
        const destructive = ids.filter((id) =>
          catalog.find((a) => a.id === id)?.requiresConfirmacion);
        if (destructive.length && !confirm(t('La macro incluye acciones que piden confirmación. ¿Seguir?'))) return;
        let ok = 0;
        for (const id of ids) {
          const r = await runPcButton(ctx, id, { confirmed: destructive.length > 0 });
          if (r.ok) ok += 1;
        }
        ctx.toast(ok === ids.length ? `✓ ${t('Macro completa ({ok}/{total})', { ok, total: ids.length })}` : `✗ ${t('Macro: {ok}/{total} acciones', { ok, total: ids.length })}`);
      };
    },
  },
  'media-play': {
    mount(el, ctx) {
      el.innerHTML = `${head('⏯', 'Media PC')}<button class="big-btn media-big">⏯</button><div class="sub">${t('Play / pausa en la PC')}</div>`;
      el.querySelector('button').onclick = async () => {
        const r = await ctx.api('/api/media/play-pause', { method: 'POST' });
        if (!r.ok) ctx.toast(`✗ ${r.error}`);
      };
    },
  },
  volume: {
    mount(el, ctx) {
      el.innerHTML = `${head('♪', 'Volumen PC')}<div class="media-row vol-row">
        <button data-m="vol-down" aria-label="${t('Bajar volumen')}">−</button>
        <button data-m="mute" aria-label="${t('Silenciar')}">✕</button>
        <button data-m="vol-up" aria-label="${t('Subir volumen')}">+</button></div>`;
      el.querySelectorAll('[data-m]').forEach((b) => b.onclick = async () => {
        const r = await ctx.api(`/api/media/${b.dataset.m}`, { method: 'POST' });
        if (!r.ok) ctx.toast(`✗ ${r.error}`);
      });
    },
  },
  'webhook-post': {
    mount(el, ctx) {
      el.innerHTML = `${head('⇥', 'Webhook')}<button class="big-btn">${esc(ctx.props.label || t('Enviar'))}</button>
        <div class="sub">${esc(ctx.props.url || t('Configurá la URL en el editor'))}</div>`;
      el.querySelector('button').onclick = async () => {
        if (!/^https?:\/\//.test(ctx.props.url || '')) return ctx.toast(`✗ ${t('URL de webhook inválida')}`);
        try {
          const res = await fetch(ctx.props.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: ctx.props.body || JSON.stringify({ source: 'deck-knj', at: new Date().toISOString() }),
          });
          ctx.toast(res.ok ? `✓ ${t('Webhook enviado')}` : `✗ Webhook HTTP ${res.status}`);
        } catch { ctx.toast(`✗ ${t('No se pudo enviar el webhook')}`); }
      };
    },
  },
  clipboard: {
    mount(el, ctx) {
      let value = '';
      const draw = () => {
        el.innerHTML = `${head('▤', 'Portapapeles')}
          <div class="mono-box">${esc(value || t('Tocá pegar para leerlo'))}</div>
          <div class="btn-row"><button data-p>${t('Pegar')}</button><button data-c ${value ? '' : 'disabled'}>${t('Copiar')}</button></div>`;
        el.querySelector('[data-p]').onclick = async () => {
          try { value = (await navigator.clipboard.readText()).slice(0, 500) || t('(vacío)'); }
          catch { ctx.toast(`✗ ${t('Portapapeles no disponible: revisá el permiso')}`); }
          draw();
        };
        const copy = el.querySelector('[data-c]');
        if (copy) copy.onclick = async () => {
          try { await navigator.clipboard.writeText(value); ctx.toast(`✓ ${t('Copiado')}`); }
          catch { ctx.toast(`✗ ${t('No se pudo copiar')}`); }
        };
      };
      draw();
    },
  },
  share: buttonWidget('↗', 'Compartir', '↗ Compartir', async (ctx) => {
    const text = ctx.props.text || 'https://tuweb.knjpro.site';
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); ctx.toast(`✓ ${t('Copiado para compartir')}`); }
    } catch { /* el usuario canceló */ }
  }),
  // ---- IA: la clave vive en el agente, nunca en el panel ----
  'ai-chat': {
    mount(el, ctx) {
      const aiSessionKey = scopedStorageKey(ctx, 'ai-session');
      let sessionId = localStorage.getItem(aiSessionKey) || null;
      let busy = false;
      const draw = (note = '') => {
        el.innerHTML = `${head('✦', 'Chat con IA')}
          <div class="sub ai-model-line">${esc(ctx.props.provider || 'principal')}${ctx.props.model ? ` · ${esc(ctx.props.model)}` : ''}</div>
          <div class="ai-msgs" aria-live="polite"></div>
          <div class="ai-row"><input class="ai-input" placeholder="${t('Escribí a la IA…')}" aria-label="${t('Mensaje para la IA')}">
          <button class="ai-send">${t('Enviar')}</button></div>
          <div class="ai-row small"><button class="ai-new">+ ${t('Nueva sesión')}</button>
          <span class="sub">${esc(note)}</span></div>`;
        const input = el.querySelector('.ai-input');
        const msgs = el.querySelector('.ai-msgs');
        const add = (role, text) => {
          const d = document.createElement('div');
          d.className = `ai-msg ${role}`; d.textContent = text;
          msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight;
        };
        const send = async () => {
          const text = input.value.trim();
          if (!text || busy) return;
          busy = true; input.value = ''; add('user', text); add('assistant', '…');
          const r = await ctx.api('/api/ai/chat', { method: 'POST', body: JSON.stringify({
            providerId: ctx.props.provider || 'principal', model: ctx.props.model || null,
            sessionId, message: text, system: ctx.props.system || null,
            monthlyTokenLimit: ctx.props.monthlyTokenLimit || null,
            monthlyRequestLimit: ctx.props.monthlyRequestLimit || null,
          }) });
          busy = false;
          msgs.lastChild.remove();
          if (!r.ok) {
            add('error', r.code === 'sin-clave'
              ? t('Sin clave configurada en el agente. Cargá DECK_AI_API_KEY y DECK_AI_MODEL en Coolify o en el entorno del agente.')
              : (r.error || t('No se pudo hablar con la IA.')));
            return;
          }
          sessionId = r.sessionId;
          localStorage.setItem(aiSessionKey, sessionId);
          el.querySelector('.ai-model-line').textContent = `${r.providerName} · ${r.model}`;
          add('assistant', r.reply || t('Sin texto de respuesta.'));
          for (const p of r.proposals || []) {
            add('error', `⚠ ${t('La IA propuso: {label}. Aprobala o rechazala en el widget Aprobaciones de IA.', { label: p.label })}`);
          }
        };
        el.querySelector('.ai-send').onclick = send;
        input.onkeydown = (e) => { if (e.key === 'Enter') send(); };
        el.querySelector('.ai-new').onclick = () => {
          sessionId = null; localStorage.removeItem(aiSessionKey); draw(t('Sesión nueva'));
        };
        // Historial corto de la sesión guardada en el agente.
        if (sessionId) {
          ctx.api(`/api/ai/sessions/${sessionId}`).then((r) => {
            if (!r.ok) return;
            for (const m of (r.session.messages || []).slice(-6)) add(m.role, m.content);
            el.querySelector('.ai-model-line').textContent =
              `${r.session.providerId} · ${r.session.model} · ${r.session.name}`;
          }).catch(() => {});
        }
      };
      draw();
    },
  },
  'ai-usage': asyncWidget('▰', 'Cuota de IA', async (ctx) => {
    const q = new URLSearchParams();
    for (const k of ['provider', 'model', 'monthlyTokenLimit', 'monthlyRequestLimit',
      'priceInputPer1M', 'priceOutputPer1M']) {
      if (ctx.props[k]) q.set(k, ctx.props[k]);
    }
    const [prov, r] = await Promise.all([
      ctx.api('/api/ai/providers'), ctx.api(`/api/ai/usage?${q}`)]);
    const configured = (prov.providers || []).some((p) => p.configured);
    const u = r.usage || {};
    const pct = Math.max(u.tokenPct || 0, u.requestPct || 0);
    const warn = u.level === 'limit' ? `⛔ ${t('Cuota mensual alcanzada')}`
      : u.level === 'warn' ? `⚠ ${t('Cerca del límite mensual')}` : '';
    const fmt = (n) => (n || 0).toLocaleString(locale());
    return `${head('▰', 'Cuota de IA')}
      <div class="big mid">${fmt(u.totalTokens)}<small> tokens</small></div>
      <div class="bar ${u.level !== 'ok' ? 'hot' : ''}"><i style="width:${Math.min(100, pct)}%"></i></div>
      <div class="sub">${u.month} · ${t('{n} pedidos', { n: fmt(u.requests) })}${u.tokenLimit ? ` · ${t('límite {n} tokens ({pct}%)', { n: fmt(u.tokenLimit), pct: u.tokenPct })}` : ` · ${t('sin límite cargado')}`}${u.cost ? `<br>${t('Costo estimado: {moneda} {monto}', { moneda: u.cost.currency, monto: u.cost.amount })}` : ''}${warn ? `<br><b>${warn}</b>` : ''}${u.forecast ? `<br>${u.forecast.enoughData
        ? t('Pronóstico fin de mes: {n} tokens · reset {fecha}', { n: fmt(u.forecast.projectedTokens), fecha: new Date(u.forecast.resetAt).toLocaleDateString(locale()) })
        : t('Pronóstico: faltan datos · reset {fecha}', { fecha: new Date(u.forecast.resetAt).toLocaleDateString(locale()) })}${u.forecast.daysToTokenLimit != null ? ` · ${t('límite en ~{n} días', { n: u.forecast.daysToTokenLimit })}` : ''}` : ''}${configured ? '' : `<br>${t('Sin clave configurada en el agente')}`}</div>`;
  }, 60),
  'ai-status': {
    mount(el, ctx) {
      const draw = async () => {
        el.innerHTML = `${head('●', 'Proveedores IA')}<div class="sub">${t('Consultando…')}</div>`;
        const r = await ctx.api('/api/ai/health');
        const list = r.health || [];
        if (!list.length) {
          el.innerHTML = `${head('●', 'Proveedores IA')}
            <div class="big mid">—</div>
            <div class="sub">${t('Sin clave configurada en el agente. Cargá DECK_AI_API_KEY y DECK_AI_MODEL en Coolify o en el entorno del agente.')}</div>`;
          return;
        }
        el.innerHTML = `${head('●', 'Proveedores IA')}
          <div class="ai-list">${list.map((h) => `<div class="ai-item">
            <span class="${h.ok ? 'ok-text' : 'bad-text'}">●</span>
            <span class="ai-item-main"><b>${esc(h.name)}</b><small>${h.configured
              ? (h.ok ? `OK · ${h.latencyMs} ms` : `${esc(h.code)} · ${esc(h.error || '')}`)
              : t('Sin clave configurada')}</small></span></div>`).join('')}</div>
          <button class="ai-ping" title="${t('Probar ahora')}">↻</button>`;
        el.querySelector('.ai-ping').onclick = draw;
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 120 === 0) draw(); });
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  'ai-sessions': {
    mount(el, ctx) {
      const draw = async () => {
        const r = await ctx.api('/api/ai/sessions');
        const list = r.sessions || [];
        el.innerHTML = `${head('☰', 'Sesiones de IA')}
          <div class="ai-list">${list.length ? list.map((s) => `<div class="ai-item">
            <span class="ai-item-main"><b>${esc(s.name)}</b>
            <small>${esc(s.model || '')} · ${t('{n} mensajes', { n: s.messages })}</small></span>
            <button data-continue="${s.id}" title="${t('Continuar en el chat')}">▶</button>
            <button data-rename="${s.id}" title="${t('Renombrar')}">✎</button>
            <button data-del="${s.id}" title="${t('Borrar')}">✕</button></div>`).join('')
            : `<div class="sub">${t('Todavía no hay sesiones. Hablá desde el widget Chat con IA.')}</div>`}</div>`;
        el.querySelectorAll('[data-continue]').forEach((b) => b.onclick = () => {
          localStorage.setItem(scopedStorageKey(ctx, 'ai-session'), b.dataset.continue);
          ctx.toast(t('Sesión lista: abrí el widget Chat con IA'));
        });
        el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
          await ctx.api(`/api/ai/sessions/${b.dataset.del}`, { method: 'DELETE' });
          draw();
        });
        el.querySelectorAll('[data-rename]').forEach((b) => b.onclick = async () => {
          const name = prompt(t('Nombre de la sesión'));
          if (!name) return;
          await ctx.api(`/api/ai/sessions/${b.dataset.rename}`,
            { method: 'PATCH', body: JSON.stringify({ name }) });
          draw();
        });
      };
      draw();
    },
  },
  'ai-approvals': {
    mount(el, ctx) {
      const draw = async () => {
        const r = await ctx.api('/api/ai/approvals');
        const list = (r.approvals || []).filter((a) => a.status === 'pending');
        const kindLabel = { open_url: t('Abrir URL'), run_action: t('Acción permitida'), webhook: 'Webhook', automation: t('Regla de automatización') };
        el.innerHTML = `${head('✓', 'Aprobaciones de IA')}
          <div class="ai-list">${list.length ? list.map((a) => `<div class="ai-item col">
            <span class="ai-item-main"><b>${esc(a.label)}</b>
            <small>${kindLabel[a.kind] || a.kind}${a.url ? ` · ${esc(a.url)}` : ''}${a.actionId ? ` · ${esc(a.actionId)}` : ''}</small></span>
            <span class="ai-row"><button class="ai-approve" data-approve="${a.id}">✓ ${t('Aprobar')}</button>
            <button data-reject="${a.id}">✕ ${t('Rechazar')}</button></span></div>`).join('')
            : `<div class="sub">${t('Nada pendiente. La IA nunca ejecuta acciones sensibles sin tu aprobación.')}</div>`}</div>`;
        const decide = async (id, decision) => {
          const out = await ctx.api(`/api/ai/approvals/${id}/decide`,
            { method: 'POST', body: JSON.stringify({ decision }) });
          ctx.toast(out.ok ? (out.approval.result || t('Listo')) : (out.error || t('Error')));
          draw();
        };
        el.querySelectorAll('[data-approve]').forEach((b) => b.onclick = () => decide(b.dataset.approve, 'approve'));
        el.querySelectorAll('[data-reject]').forEach((b) => b.onclick = () => decide(b.dataset.reject, 'reject'));
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 15 === 0) draw(); });
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  // ---- Automatización / Casa (v0.8.0): reglas, MQTT, Home Assistant ----
  // Claves solo en el agente; sin configurar, estado honesto con la variable.
  'automation-status': asyncWidget('⚙', 'Automatización', async (ctx) => {
    const r = await ctx.api('/api/automation/status');
    const a = r.automation || {};
    const last = (a.history || [])[0];
    return `${head('⚙', 'Automatización')}
      <div class="big mid">${a.enabled ?? 0}<small>/${a.rules ?? 0} ${t('reglas')}</small></div>
      <div class="sub">${a.rules ? t('Reglas activas en el agente') : t('Sin reglas todavía: crealas en el editor → Automatización y casa')}${last ? `<br>${t('Último')}: ${esc(last.ruleName)} · ${last.ok ? '✓' : '✗'} ${esc(last.detail || '')}` : ''}</div>`;
  }, 30),
  'automation-history': asyncWidget('☰', 'Historial de reglas', async (ctx) => {
    const r = await ctx.api('/api/automation/history');
    const list = (r.history || []).slice(0, 6);
    return `${head('☰', 'Historial de reglas')}
      <div class="ai-list">${list.length ? list.map((h) => `<div class="ai-item">
        <span class="${h.ok ? 'ok-text' : 'bad-text'}">●</span>
        <span class="ai-item-main"><b>${esc(h.ruleName)}</b>
        <small>${new Date(h.at).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${esc(h.reason || '')} · ${esc(h.detail || '')}</small></span></div>`).join('')
        : `<div class="sub">${t('Todavía no se disparó ninguna regla.')}</div>`}</div>`;
  }, 30),
  'rule-run': {
    mount(el, ctx) {
      el.innerHTML = `${head('▶', 'Regla')}<button class="big-btn">${esc(ctx.props.label || t('Ejecutar regla'))}</button>
        <div class="sub">${ctx.props.ruleId ? t('Dispara la regla ahora') : t('Elegí la regla en el editor')}</div>`;
      el.querySelector('button').onclick = async () => {
        if (!ctx.props.ruleId) return ctx.toast(`✗ ${t('Elegí la regla en el editor')}`);
        const r = await ctx.api(`/api/automation/rules/${encodeURIComponent(ctx.props.ruleId)}/run`, { method: 'POST' });
        ctx.toast(r.pendingApproval ? `⚠ ${t('Esperando tu aprobación')}`
          : r.ok ? `✓ ${r.label || t('Regla ejecutada')}` : `✗ ${r.error || t('No se pudo')}`);
      };
    },
  },
  notifications: asyncWidget('🔔', 'Notificaciones', async (ctx) => {
    const r = await ctx.api('/api/automation/notifications');
    const list = (r.notifications || []).slice(0, 6);
    const unread = r.unread ?? unreadCount(r.notifications);
    return `${head('🔔', 'Notificaciones')}
      ${unread ? `<div class="sub">${t('{n} sin leer', { n: unread })}</div>` : ''}
      <div class="ai-list">${list.length ? list.map((n) => `<div class="ai-item">
        <span class="ai-item-main"><b>${n.read ? '' : '● '}${esc(n.title || n.message || n.detail || '')}</b>
        <small>${esc(n.title ? (n.message || '') : (n.ruleName || ''))} · ${new Date(n.at).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small></span></div>`).join('')
        : `<div class="sub">${t('Sin avisos. Las reglas con acción «Notificar» aparecen acá.')}</div>`}</div>`;
  }, 30),
  'mqtt-status': asyncWidget('⇄', 'MQTT', async (ctx) => {
    const r = await ctx.api('/api/mqtt/status');
    const m = r.mqtt || {};
    if (!m.configured) {
      return `${head('⇄', 'MQTT')}<div class="big mid">—</div>
        <div class="sub">${t('Sin broker configurado en el agente. Cargá DECK_MQTT_URL y DECK_MQTT_TOPICS en Coolify o en el entorno del agente.')}</div>`;
    }
    return `${head('⇄', 'MQTT')}
      <div class="big mid ${m.connected ? 'ok-text' : 'bad-text'}">● ${m.connected ? t('Conectado') : t('Sin conexión')}</div>
      <div class="sub">${esc(m.host)}:${m.port} · ${m.subscriptions?.length || 0} topics${m.lastError ? `<br>${esc(m.lastError)}` : ''}</div>`;
  }, 30),
  'mqtt-value': asyncWidget('⇥', 'MQTT', async (ctx) => {
    const topic = ctx.props.topic || '';
    if (!topic) return `${head('⇥', ctx.props.label || 'MQTT')}<div class="big mid">—</div><div class="sub">${t('Configurá el topic en el editor')}</div>`;
    const r = await ctx.api(`/api/mqtt/value?topic=${encodeURIComponent(topic)}`);
    if (!r.configured) {
      return `${head('⇥', ctx.props.label || topic)}<div class="big mid">—</div>
        <div class="sub">${t('Sin broker MQTT en el agente (DECK_MQTT_URL).')}</div>`;
    }
    const v = r.value;
    return `${head('⇥', ctx.props.label || topic)}
      <div class="big mid">${esc(v ? v.payload : '—')}</div>
      <div class="sub">${esc(topic)}${v ? ` · ${new Date(v.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}` : ` · ${t('esperando mensajes')}`}${r.connected ? '' : ` · ${t('sin conexión')}`}</div>`;
  }, 10),
  'mqtt-publish': {
    mount(el, ctx) {
      el.innerHTML = `${head('⇤', 'MQTT')}<button class="big-btn">${esc(ctx.props.label || t('Publicar'))}</button>
        <div class="sub">${esc(ctx.props.topic || t('Configurá el topic en el editor'))}${ctx.props.payload ? ` = ${esc(ctx.props.payload)}` : ''}</div>`;
      el.querySelector('button').onclick = async () => {
        if (!ctx.props.topic) return ctx.toast(`✗ ${t('Configurá el topic en el editor')}`);
        const r = await ctx.api('/api/mqtt/publish', { method: 'POST',
          body: JSON.stringify({ topic: ctx.props.topic, payload: ctx.props.payload ?? 'ON' }) });
        ctx.toast(r.ok ? `✓ ${t('Publicado en {topic}', { topic: ctx.props.topic })}` : `✗ ${r.error || t('No se pudo publicar')}`);
      };
    },
  },
  'ha-status': asyncWidget('⌂', 'Home Assistant', async (ctx) => {
    const r = await ctx.api('/api/ha/status');
    const h = r.ha || {};
    if (!h.configured) {
      return `${head('⌂', 'Home Assistant')}<div class="big mid">—</div>
        <div class="sub">${t('Sin configurar en el agente. Cargá DECK_HA_URL y DECK_HA_TOKEN en Coolify o en el entorno del agente.')}</div>`;
    }
    return `${head('⌂', 'Home Assistant')}
      <div class="big mid ${h.ok ? 'ok-text' : 'bad-text'}">● ${h.ok ? t('En línea') : t('Sin respuesta')}</div>
      <div class="sub">${esc(h.host || '')}${h.error ? `<br>${esc(h.error)}` : ''}</div>`;
  }, 60),
  'ha-entity': asyncWidget('⌂', 'Casa', async (ctx) => {
    const id = ctx.props.entityId || '';
    if (!id) return `${head('⌂', ctx.props.label || 'Casa')}<div class="big mid">—</div><div class="sub">${t('Elegí la entidad en el editor')}</div>`;
    const r = await ctx.api(`/api/ha/state/${encodeURIComponent(id)}`);
    if (!r.ok) return `${head('⌂', ctx.props.label || id)}<div class="big mid">—</div><div class="sub">${esc(r.error || t('Sin datos'))}</div>`;
    const e = r.entity;
    return `${head('⌂', ctx.props.label || e.name)}
      <div class="big mid">${esc(e.state)}${e.unit ? `<small> ${esc(e.unit)}</small>` : ''}</div>
      <div class="sub">${esc(e.entityId)}</div>`;
  }, 15),
  'ha-switch': {
    mount(el, ctx) {
      const draw = async () => {
        const id = ctx.props.entityId || '';
        if (!id) { el.innerHTML = `${head('⏻', ctx.props.label || t('Interruptor'))}<div class="sub">${t('Elegí la entidad en el editor')}</div>`; return; }
        const r = await ctx.api(`/api/ha/state/${encodeURIComponent(id)}`);
        const e = r.entity;
        const on = e?.state === 'on';
        el.innerHTML = `${head('⏻', ctx.props.label || e?.name || id)}
          <button class="big-btn ${on ? 'on-state' : ''}">${r.ok ? (on ? `● ${t('Encendido')}` : `○ ${t('Apagado')}`) : '—'}</button>
          <div class="sub">${r.ok ? esc(id) : esc(r.error || 'Sin datos')}</div>`;
        el.querySelector('button').onclick = async () => {
          const out = await ctx.api('/api/ha/service', { method: 'POST',
            body: JSON.stringify({ entityId: id, service: 'toggle' }) });
          if (!out.ok) ctx.toast(`✗ ${out.error || t('No se pudo')}`);
          draw();
        };
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 15 === 0) draw(); });
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  'ha-light': {
    mount(el, ctx) {
      const draw = async () => {
        const id = ctx.props.entityId || '';
        if (!id) { el.innerHTML = `${head('💡', ctx.props.label || t('Luz'))}<div class="sub">${t('Elegí la entidad en el editor')}</div>`; return; }
        const r = await ctx.api(`/api/ha/state/${encodeURIComponent(id)}`);
        const e = r.entity;
        const on = e?.state === 'on';
        el.innerHTML = `${head('💡', ctx.props.label || e?.name || id)}
          <div class="ai-row"><button class="big-btn ${on ? 'on-state' : ''}" data-toggle>${r.ok ? (on ? `● ${t('Encendida')}` : `○ ${t('Apagada')}`) : '—'}</button></div>
          <div class="media-row vol-row">
            <button data-bright="25">25%</button><button data-bright="50">50%</button>
            <button data-bright="75">75%</button><button data-bright="100">100%</button>
          </div>
          <div class="sub">${r.ok ? `${esc(id)}${e.brightness != null ? ` · ${t('brillo {n}%', { n: e.brightness })}` : ''}` : esc(r.error || 'Sin datos')}</div>`;
        const call = async (service, extra = {}) => {
          const out = await ctx.api('/api/ha/service', { method: 'POST',
            body: JSON.stringify({ entityId: id, service, ...extra }) });
          if (!out.ok) ctx.toast(`✗ ${out.error || t('No se pudo')}`);
          draw();
        };
        el.querySelector('[data-toggle]').onclick = () => call('toggle');
        el.querySelectorAll('[data-bright]').forEach((b) => b.onclick = () =>
          call('turn_on', { brightnessPct: Number(b.dataset.bright) }));
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 15 === 0) draw(); });
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  'ha-scene': {
    mount(el, ctx) {
      el.innerHTML = `${head('✦', 'Escena HA')}<button class="big-btn">${esc(ctx.props.label || t('Activar'))}</button>
        <div class="sub">${esc(ctx.props.entityId || t('Elegí la escena/script en el editor'))}</div>`;
      el.querySelector('button').onclick = async () => {
        if (!ctx.props.entityId) return ctx.toast(`✗ ${t('Elegí la escena/script en el editor')}`);
        const r = await ctx.api('/api/ha/service', { method: 'POST',
          body: JSON.stringify({ entityId: ctx.props.entityId, service: 'turn_on' }) });
        ctx.toast(r.ok ? `✓ ${t('Activado')}` : `✗ ${r.error || t('No se pudo')}`);
      };
    },
  },
  'ha-climate': asyncWidget('♨', 'Clima HA', async (ctx) => {
    const id = ctx.props.entityId || '';
    if (!id) return `${head('♨', ctx.props.label || t('Clima'))}<div class="big mid">—</div><div class="sub">${t('Elegí el termostato en el editor')}</div>`;
    const r = await ctx.api(`/api/ha/state/${encodeURIComponent(id)}`);
    if (!r.ok) return `${head('♨', ctx.props.label || id)}<div class="big mid">—</div><div class="sub">${esc(r.error || t('Sin datos'))}</div>`;
    const e = r.entity;
    return `${head('♨', ctx.props.label || e.name)}
      <div class="big mid">${e.currentTemperature ?? '—'}<small> °C</small></div>
      <div class="sub">${esc(e.state)}${e.temperature != null ? ` · ${t('objetivo {n} °C', { n: e.temperature })}` : ''} · ${esc(id)}</div>`;
  }, 30),
  'knj-ai-status': asyncWidget('✦', 'IA KNJ', async (ctx) => {
    const r = await ctx.api(`/api/proxy?url=${encodeURIComponent('https://bots.knjpro.site/health')}`);
    const up = r && r.status != null && r.status < 500;
    return `${head('✦', 'KNJ BOT CLOUD · IA')}
      <div class="big mid ${up ? 'ok-text' : 'bad-text'}">● ${up ? t('En línea') : t('Sin respuesta')}</div>
      <div class="sub">${t('Salud general de bots.knjpro.site')}${r?.ms != null ? ` · ${r.ms} ms` : ''}<br>${t('El semáforo interno de IA de KNJ no es público: se ve en el panel de KNJ BOT CLOUD.')}</div>`;
  }, 120),
  // ---- KNJ ----
  'knj-bots': asyncWidget('⬢', 'Bots KNJ', async (ctx) => {
    const r = await ctx.api(`/api/proxy?url=${encodeURIComponent('https://bots.knjpro.site/health')}`);
    const up = r && r.status != null && r.status < 500;
    let detail = '';
    try {
      const body = JSON.parse(r.body || '{}');
      detail = body.status || body.ok === true ? 'OK' : '';
      if (typeof body === 'object') {
        const bits = Object.entries(body).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v))
          .slice(0, 3).map(([k, v]) => `${k}: ${v}`);
        detail = bits.join(' · ');
      }
    } catch { detail = ''; }
    return `${head('⬢', 'KNJ BOT CLOUD')}
      <div class="big mid ${up ? 'ok-text' : 'bad-text'}">● ${up ? t('En línea') : t('Sin respuesta')}</div>
      <div class="sub">bots.knjpro.site${r?.ms != null ? ` · ${r.ms} ms` : ''}${detail ? `<br>${esc(detail)}` : ''}</div>`;
  }, 120),
  // ---- Fase 6 (v0.9.0): pila, radio, GitHub, oración, control, historial ----
  'smart-stack': {
    mount(el, ctx) {
      const items = Array.isArray(ctx.props.items) ? ctx.props.items : [];
      const intervalSec = Math.max(3, Math.round(num(ctx.props.intervalSec, 10)) || 10);
      if (!items.length) {
        el.innerHTML = `${head('▦', 'Pila inteligente')}
          <div class="sub">${t('Sin widgets en la pila: agregalos en el editor.')}</div>`;
        return Object.assign(() => {}, { stop: () => {} });
      }
      let index = 0, elapsed = 0, touchX = null;
      const children = [];
      el.innerHTML = `${head('▦', 'Pila inteligente')}
        <div class="stack-slides" style="position:relative;min-height:60%"></div>
        <div class="btn-row stack-dots" role="tablist" aria-label="${t('Widgets de la pila')}"></div>`;
      const slidesBox = el.querySelector('.stack-slides');
      const dotsBox = el.querySelector('.stack-dots');
      items.forEach((item, i) => {
        const slide = document.createElement('div');
        slide.className = 'stack-slide';
        slide.style.display = i === 0 ? '' : 'none';
        slidesBox.appendChild(slide);
        const renderer = RENDERERS[item.type];
        let update = null;
        if (renderer && item.type !== 'smart-stack') {
          try {
            const mounted = renderer.mount(slide, {
              ...ctx, id: `${ctx.id || 'stack'}-${i}`,
              props: item.props || {}, span: item.span, appearance: item.appearance,
            });
            if (typeof mounted === 'function') update = mounted;
          } catch {
            slide.innerHTML = `<div class="sub">${t('Este widget no se pudo mostrar.')}</div>`;
          }
        } else {
          slide.innerHTML = `<div class="sub">${t('Widget no válido en la pila.')}</div>`;
        }
        children.push({ slide, update });
        const dot = document.createElement('button');
        dot.textContent = i === 0 ? '●' : '○';
        dot.setAttribute('aria-label', t('Widget {n} de {total}', { n: i + 1, total: items.length }));
        dot.onclick = (e) => { e.stopPropagation(); show(i); };
        dotsBox.appendChild(dot);
      });
      const show = (next) => {
        index = ((next % items.length) + items.length) % items.length;
        children.forEach((c, i) => { c.slide.style.display = i === index ? '' : 'none'; });
        [...dotsBox.children].forEach((d, i) => { d.textContent = i === index ? '●' : '○'; });
        elapsed = 0;
      };
      const advance = (dir) => show(nextStackIndex(index, items.length, dir));
      const onClick = (e) => {
        if (e.target.closest('button,input,textarea,select,a,label')) return;
        advance(1);
      };
      const onTouchStart = (e) => { touchX = e.touches?.[0]?.clientX ?? null; };
      const onTouchEnd = (e) => {
        const x = e.changedTouches?.[0]?.clientX;
        if (touchX == null || x == null) return;
        if (Math.abs(x - touchX) > 40) advance(x < touchX ? 1 : -1);
        touchX = null;
      };
      el.addEventListener('click', onClick);
      el.addEventListener('touchstart', onTouchStart, { passive: true });
      el.addEventListener('touchend', onTouchEnd, { passive: true });
      const unsub = subscribeTick(() => {
        if (items.length > 1 && ++elapsed >= intervalSec) advance(1);
      });
      const update = (c) => {
        for (const child of children) {
          try { child.update?.(c); } catch { /* aislado */ }
        }
      };
      // Cada hijo conserva sus props: el update del panel solo trae stats.
      children.forEach((child, i) => {
        const orig = child.update;
        if (orig) child.update = (c) => orig({ ...ctx, ...c, id: `${ctx.id || 'stack'}-${i}`, props: items[i].props || {} });
      });
      return Object.assign(update, { stop: () => {
        unsub();
        el.removeEventListener('click', onClick);
        el.removeEventListener('touchstart', onTouchStart);
        el.removeEventListener('touchend', onTouchEnd);
        for (const child of children) { try { child.update?.stop?.(); } catch { /* aislado */ } }
      } });
    },
  },
  radio: {
    mount(el, ctx) {
      const label = ctx.props.label || t('Radio');
      const url = ctx.props.url || 'https://ice1.somafm.com/groovesalad-128-mp3';
      let playing = false, error = '';
      const audio = document.createElement('audio');
      audio.preload = 'none';
      audio.src = url;
      const draw = () => {
        el.innerHTML = `${head('♪', label)}
          <div class="btn-row"><button data-play>${playing ? `⏸ ${t('Pausar')}` : `▶ ${t('Escuchar')}`}</button></div>
          <div class="conv-row"><span class="sub">${t('Volumen')}</span>
          <input type="range" min="0" max="100" value="${Math.round(audio.volume * 100)}"
            aria-label="${t('Volumen')}" style="flex:1"></div>
          <div class="sub">${error ? esc(error) : playing ? t('Sonando en este dispositivo') : t('Radio por internet, en este dispositivo')}</div>`;
        el.querySelector('[data-play]').onclick = async () => {
          error = '';
          try {
            if (playing) { audio.pause(); playing = false; }
            else { await audio.play(); playing = true; }
          } catch {
            playing = false;
            error = t('No se pudo reproducir el stream: revisá la URL o la conexión.');
          }
          draw();
        };
        el.querySelector('input[type=range]').oninput = (e) => {
          audio.volume = Number(e.target.value) / 100;
        };
      };
      audio.addEventListener('error', () => {
        playing = false;
        error = t('No se pudo reproducir el stream: revisá la URL o la conexión.');
        draw();
      });
      draw();
      return Object.assign(() => {}, { stop: () => { audio.pause(); audio.removeAttribute('src'); } });
    },
  },
  'now-playing': {
    mount(el, ctx) {
      const draw = () => {
        const meta = globalThis.navigator?.mediaSession?.metadata;
        const local = ctx.mode !== 'public';
        const controls = local ? `<div class="media-row">
            <button data-m="prev" aria-label="${t('Anterior')}">⏮</button>
            <button data-m="play-pause" aria-label="Play/Pausa">⏯</button>
            <button data-m="next" aria-label="${t('Siguiente')}">⏭</button></div>` : '';
        if (meta && (meta.title || meta.artist)) {
          el.innerHTML = `${head('♪', 'Sonando ahora')}
            <div class="big mid">${esc(meta.title || '—')}</div>
            <div class="sub">${esc([meta.artist, meta.album].filter(Boolean).join(' · '))}</div>${controls}`;
        } else {
          el.innerHTML = `${head('♪', 'Sonando ahora')}
            <div class="big mid">—</div>
            <div class="sub">${t('este navegador no expone qué suena')}${local ? `<br>${t('Igual podés controlar la media de la PC:')}` : ''}</div>${controls}`;
        }
        el.querySelectorAll('[data-m]').forEach((b) => b.onclick = async () => {
          const r = await ctx.api(`/api/media/${b.dataset.m}`, { method: 'POST' });
          if (!r.ok) ctx.toast(`✗ ${r.error || t('No se pudo')}`);
        });
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 5 === 0) draw(); });
      return Object.assign(draw, { stop: unsub });
    },
  },
  'external-ping': {
    mount(el, ctx) {
      const host = String(ctx.props.host || '1.1.1.1').trim();
      const port = Math.round(num(ctx.props.port, 443)) || 443;
      const title = ctx.props.label || `${host}:${port}`;
      let alive = true;
      const draw = async () => {
        try {
          const r = await ctx.api(`/api/ping?host=${encodeURIComponent(host)}&port=${port}`);
          if (!alive) return;
          el.innerHTML = `${head('◎', title)}
            <div class="big mid ${r.ok ? 'ok-text' : 'bad-text'}">${r.ok && r.ms != null ? `${r.ms}<small> ms</small>` : '—'}</div>
            <div class="sub">${r.ok ? `${esc(r.host || host)}:${r.port || port}${r.address ? ` · ${esc(r.address)}` : ''}`
              : esc(r.error || t('Sin respuesta de {host}:{port}', { host, port }))}</div>`;
        } catch (e) {
          if (alive) el.innerHTML = `${head('◎', title)}<div class="big mid">—</div>
            <div class="sub">${esc(t('Sin datos: {error}', { error: e.message || t('error de red') }))}</div>`;
        }
      };
      el.innerHTML = `${head('◎', title)}<div class="big mid">…</div><div class="sub">${t('Cargando…')}</div>`;
      draw();
      const unsub = subscribeTick((n) => { if (n % 30 === 0) draw(); });
      return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
    },
  },
  'github-ci': asyncWidget('⑂', 'CI de GitHub', async (ctx) => {
    const repo = (ctx.props.repo || 'jm181987/deck_knj').replace(/[^a-zA-Z0-9_.\/-]/g, '');
    const d = await proxyJson(ctx,
      `https://api.github.com/repos/${repo}/actions/runs?per_page=5`, 5 * 60000);
    const runs = summarizeCiRuns(d);
    return `${head('⑂', `CI · ${repo}`)}
      <div class="ai-list">${runs.length ? runs.map((r) => `<div class="ai-item">
        <span class="${r.running ? '' : r.ok ? 'ok-text' : 'bad-text'}">${r.running ? '◐' : r.ok ? '✓' : '✗'}</span>
        <span class="ai-item-main"><b>${esc(r.name)}</b>
        <small>${esc(r.running ? t('En curso') : (r.conclusion || r.status || ''))}${r.branch ? ` · ${esc(r.branch)}` : ''}${r.at ? ` · ${new Date(r.at).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}</small></span></div>`).join('')
        : `<div class="sub">${t('Sin corridas de Actions en este repo.')}</div>`}</div>`;
  }, 300),
  'github-reviews': asyncWidget('⑂', 'PRs de GitHub', async (ctx) => {
    const repo = (ctx.props.repo || 'jm181987/deck_knj').replace(/[^a-zA-Z0-9_.\/-]/g, '');
    const d = await proxyJson(ctx,
      `https://api.github.com/repos/${repo}/pulls?state=open&per_page=10`, 5 * 60000);
    const prs = summarizePullRequests(d);
    return `${head('⑂', `PRs · ${repo}`)}
      <div class="ai-list">${prs.length ? prs.map((pr) => `<div class="ai-item">
        <span class="ai-item-main"><b>#${pr.number} ${esc(pr.title)}</b>
        <small>${esc(pr.author || '')}${pr.draft ? ` · ${t('borrador')}` : ''}${pr.reviewers.length
          ? ` · ${t('revisión pedida a {nombres}', { nombres: pr.reviewers.join(', ') })}`
          : ` · ${t('sin revisión pedida')}`}</small></span></div>`).join('')
        : `<div class="sub">${t('Sin pull requests abiertas.')}</div>`}</div>`;
  }, 300),
  'prayer-times': asyncWidget('◐', 'Horarios de oración', async (ctx) => {
    const lat = num(ctx.props.lat, -30.9053), lon = num(ctx.props.lon, -55.5508);
    const method = Math.round(num(ctx.props.method, 3)) || 3;
    const d = new Date();
    const stamp = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
    const data = await proxyJson(ctx,
      `https://api.aladhan.com/v1/timings/${stamp}?latitude=${lat}&longitude=${lon}&method=${method}`,
      60 * 60000);
    const rows = parsePrayerTimings(data);
    if (!rows.length) throw new Error(t('Aladhan no trajo horarios'));
    const next = nextPrayer(rows);
    const names = { Fajr: 'Fajr', Sunrise: t('Salida del sol'), Dhuhr: 'Dhuhr',
      Asr: 'Asr', Maghrib: 'Maghrib', Isha: 'Isha' };
    return `${head('◐', `${t('Oración')} · ${ctx.props.label || ''}`)}
      ${next ? `<div class="big mid">${esc(names[next.name] || next.name)} ${esc(next.time)}</div>
      <div class="sub">${t('Próxima en {tiempo}', { tiempo: dur(next.inMinutes * 60) })}${next.tomorrow ? ` · ${t('mañana')}` : ''} · Aladhan</div>` : ''}
      <div class="ai-list">${rows.map((r) => `<div class="ai-item">
        <span class="ai-item-main"><b>${esc(names[r.name] || r.name)}</b></span>
        <span>${esc(r.time)}</span></div>`).join('')}</div>`;
  }, 900),
  'notification-center': {
    mount(el, ctx) {
      let alive = true, list = [], unread = 0;
      const draw = () => {
        el.innerHTML = `${head('🔔', 'Centro de notificaciones')}
          <div class="btn-row"><span class="sub">${unread
            ? t('{n} sin leer', { n: unread }) : t('Todo leído')}</span>
          ${unread ? `<button data-read-all>${t('Leer todas')}</button>` : ''}</div>
          <div class="ai-list">${list.length ? list.slice(0, 8).map((n) => `
            <button class="ai-item" data-notif="${esc(n.id)}" style="text-align:left;width:100%">
              <span class="ai-item-main"><b>${n.read ? '' : '● '}${esc(n.title || n.message || '')}</b>
              <small>${esc(n.title ? (n.message || '') : '')} · ${new Date(n.at).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small></span>
            </button>`).join('')
            : `<div class="sub">${t('Sin avisos. Las reglas con acción «Notificar» aparecen acá.')}</div>`}</div>`;
        el.querySelectorAll('[data-notif]').forEach((b) => b.onclick = async () => {
          const item = list.find((n) => String(n.id) === b.dataset.notif);
          if (item && !item.read) {
            await ctx.api('/api/automation/notifications/read',
              { method: 'POST', body: JSON.stringify({ id: item.id }) });
            load();
          }
        });
        const all = el.querySelector('[data-read-all]');
        if (all) all.onclick = async () => {
          await ctx.api('/api/automation/notifications/read-all', { method: 'POST' });
          load();
        };
      };
      const load = async () => {
        try {
          const r = await ctx.api('/api/automation/notifications');
          if (!alive) return;
          list = r.notifications || [];
          unread = r.unread ?? unreadCount(list);
          draw();
        } catch (e) {
          if (alive) el.innerHTML = `${head('🔔', 'Centro de notificaciones')}
            <div class="sub">${esc(t('Sin datos: {error}', { error: e.message || t('error de red') }))}</div>`;
        }
      };
      el.innerHTML = `${head('🔔', 'Centro de notificaciones')}<div class="sub">${t('Cargando…')}</div>`;
      load();
      const unsub = subscribeTick((n) => { if (n % 30 === 0) load(); });
      return Object.assign(load, { stop: () => { alive = false; unsub(); } });
    },
  },
  'process-control': {
    mount(el, ctx) {
      if (ctx.mode === 'public') {
        el.innerHTML = `${head('☰', 'Control de procesos')}
          <div class="big mid">—</div>
          <div class="sub">${t('solo agente local')}: ${t('controlar procesos solo funciona con el agente en tu PC.')}</div>`;
        return Object.assign(() => {}, { stop: () => {} });
      }
      let config = null;
      const actions = [['terminate', t('Terminar')], ['kill', t('Matar')],
        ['suspend', t('Suspender')], ['resume', t('Reanudar')]];
      const draw = (c) => {
        const procs = (c.stats?.processes || []).filter((p) => p.pid != null).slice(0, 6);
        el.innerHTML = `${head('☰', 'Control de procesos')}
          ${config?.processControl?.allowNames?.length
            ? `<div class="sub">${t('Permitidos')}: ${esc(config.processControl.allowNames.join(', '))}</div>` : ''}
          <div class="ai-list">${procs.length ? procs.map((p) => `<div class="ai-item col">
            <span class="ai-item-main"><b>${esc(p.name)}</b>
            <small>PID ${p.pid}${p.cpu != null ? ` · CPU ${p.cpu.toFixed(1)}%` : ''}${p.mem != null ? ` · ${gb(p.mem)}` : ''}</small></span>
            <span class="btn-row">${actions.map(([action, label]) =>
              `<button data-pid="${p.pid}" data-action="${action}" data-name="${esc(p.name)}">${label}</button>`).join('')}</span>
          </div>`).join('')
          : `<div class="sub">${t('Sin procesos con PID en los datos del agente.')}</div>`}</div>`;
        el.querySelectorAll('[data-pid]').forEach((b) => b.onclick = async () => {
          const label = actions.find(([a]) => a === b.dataset.action)?.[1] || b.dataset.action;
          if (!confirm(t('¿{accion} el proceso {nombre} (PID {pid})?',
            { accion: label, nombre: b.dataset.name, pid: b.dataset.pid }))) return;
          const r = await ctx.api('/api/process/control', { method: 'POST',
            body: JSON.stringify({ pid: Number(b.dataset.pid), action: b.dataset.action, confirm: true }) });
          ctx.toast(r.ok ? `✓ ${t('Hecho')}` : `✗ ${r.error || t('No se pudo')}`);
        });
      };
      ctx.api('/api/control/config').then((r) => { config = r; draw(ctx); }).catch(() => {});
      draw(ctx);
      return draw;
    },
  },
  'key-combo': {
    mount(el, ctx) {
      if (ctx.mode === 'public') {
        el.innerHTML = `${head('⌘', 'Atajos de teclado')}
          <div class="big mid">—</div>
          <div class="sub">${t('solo agente local')}: ${t('las combinaciones de teclas solo funcionan con el agente en tu PC.')}</div>`;
        return Object.assign(() => {}, { stop: () => {} });
      }
      let alive = true;
      const load = async () => {
        try {
          const r = await ctx.api('/api/control/config');
          if (!alive) return;
          const combos = r.combos || [];
          el.innerHTML = `${head('⌘', 'Atajos de teclado')}
            ${combos.length ? `<div class="link-list">${combos.map((c) =>
              `<button data-combo="${esc(c.id)}">${esc(c.label || c.id)}${c.keys ? ` · ${esc(Array.isArray(c.keys) ? c.keys.join('+') : c.keys)}` : ''}</button>`).join('')}</div>`
            : `<div class="sub">${t('Sin combinaciones configuradas en el agente.')}</div>`}`;
          el.querySelectorAll('[data-combo]').forEach((b) => b.onclick = async () => {
            const out = await ctx.api('/api/keys', { method: 'POST',
              body: JSON.stringify({ comboId: b.dataset.combo }) });
            ctx.toast(out.ok ? `✓ ${t('Hecho')}` : `✗ ${out.error || t('No se pudo')}`);
          });
        } catch (e) {
          if (alive) el.innerHTML = `${head('⌘', 'Atajos de teclado')}
            <div class="sub">${esc(t('Sin datos: {error}', { error: e.message || t('error de red') }))}</div>`;
        }
      };
      el.innerHTML = `${head('⌘', 'Atajos de teclado')}<div class="sub">${t('Cargando…')}</div>`;
      load();
      return Object.assign(load, { stop: () => { alive = false; } });
    },
  },
  'history-chart': {
    mount(el, ctx) {
      const metric = ['cpu', 'ram', 'network', 'battery'].includes(ctx.props.metric)
        ? ctx.props.metric : 'cpu';
      const titles = { cpu: 'CPU', ram: 'RAM', network: t('Red'), battery: t('Batería') };
      const draw = async (c) => {
        const samples = historyOf(c);
        let series, current;
        if (metric === 'network') {
          const rx = historySeries(samples, 'rx').map((x) => x.value);
          const tx = historySeries(samples, 'tx').map((x) => x.value);
          series = [rx, tx];
          current = `↓ ${rate(c.stats?.network?.rxRate)} · ↑ ${rate(c.stats?.network?.txRate)}`;
        } else if (metric === 'battery') {
          let vals = historySeries(samples, 'battery').map((x) => x.value);
          if (vals.length < 2) {
            const d = await sharedDeviceSnapshot();
            if (d.battery) vals = deviceBatteryHistory(d.battery.level).map((r) => r.level);
            current = d.battery ? `${d.battery.level}% · ${t('este dispositivo')}` : '—';
          } else {
            current = `${Math.round(vals[vals.length - 1])}%`;
          }
          series = vals;
        } else {
          series = historySeries(samples, metric).map((x) => x.value);
          const pct = metric === 'cpu' ? c.stats?.cpu?.percent : c.stats?.ram?.usedPercent;
          current = pct != null ? `${pct}%` : (series.length ? `${Math.round(series[series.length - 1])}%` : '—');
        }
        const has = (Array.isArray(series[0]) ? series[0].length : series.length) >= 2;
        el.innerHTML = `${head('▰', `${t('Historial')} · ${titles[metric]}`)}
          <div class="sub"><b>${esc(current)}</b> · ${t('Última hora')}</div>
          ${has ? sparklineSvg(series, { height: 44, label: t('Historial de la última hora') })
            : `<div class="sub">${t('Todavía no hay muestras de la última hora.')}</div>`}`;
      };
      draw(ctx);
      return draw;
    },
  },
  'knj-links': {
    mount(el, ctx) {
      const links = [
        [t('Tu web KNJ'), 'https://tuweb.knjpro.site'],
        [t('Bots KNJ'), 'https://bots.knjpro.site'],
        ['WhatsApp KNJ', 'https://wa.me/message/W7FN2N5R5DRJI1'],
      ];
      el.innerHTML = `${head('↗', 'Accesos KNJ')}<div class="link-list">${links.map(([label, url]) =>
        `<button data-url="${url}">${label} ↗</button>`).join('')}</div>`;
      el.querySelectorAll('[data-url]').forEach((b) => b.onclick = () => openShortcutOnPc(ctx, b.dataset.url, 'accesos-knj'));
    },
  },
  // ---- Fase 7 (v0.10.0): OBS, audio, sesiones locales, estado KNJ ----
  'obs-scene': {
    mount(el, ctx) {
      let alive = true;
      const draw = async (force = false) => {
        const r = await obsState(ctx, force);
        if (!alive) return;
        const obs = r.obs || r;
        if (!obs.ok) {
          el.innerHTML = `${head('▣', 'OBS · Escenas')}<div class="big mid">—</div><div class="sub">${esc(obsErrorText(obs))}</div>`;
          return;
        }
        el.innerHTML = `${head('▣', 'OBS · Escenas')}
          <div class="sub">● ${t('OBS conectado')} · ${t('En programa')}: <b>${esc(obs.currentScene || '—')}</b></div>
          <div class="obs-scenes">${(obs.scenes || []).map((name) =>
            `<button data-scene="${esc(name)}" class="${name === obs.currentScene ? 'on' : ''}">${esc(name)}</button>`).join('')}</div>`;
        el.querySelectorAll('[data-scene]').forEach((b) => b.onclick = async () => {
          const res = await ctx.api('/api/obs/action', { method: 'POST',
            body: JSON.stringify({ action: 'scene', scene: b.dataset.scene }) });
          ctx.toast(res.ok ? res.label : (res.error || t('No se pudo')));
          draw(true);
        });
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 5 === 0) draw(); });
      return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
    },
  },
  'obs-record': obsToggleWidget('●', 'Grabar OBS', 'record-toggle',
    (o) => o.recording, (o) => o.recordTimecode),
  'obs-stream': obsToggleWidget('◎', 'Stream OBS', 'stream-toggle',
    (o) => o.streaming, (o) => o.streamTimecode),
  'obs-mic': {
    mount(el, ctx) {
      let alive = true;
      const draw = async (force = false) => {
        const r = await obsState(ctx, force);
        if (!alive) return;
        const obs = r.obs || r;
        if (!obs.ok) {
          el.innerHTML = `${head('🎙', 'Micrófono OBS')}<div class="big mid">—</div><div class="sub">${esc(obsErrorText(obs))}</div>`;
          return;
        }
        const mic = (obs.mics || []).find((m) => !ctx.props.input || m.name === ctx.props.input)
          || (obs.mics || [])[0];
        if (!mic) {
          el.innerHTML = `${head('🎙', 'Micrófono OBS')}<div class="big mid">—</div><div class="sub">${t('OBS no expone una fuente de micrófono.')}</div>`;
          return;
        }
        el.innerHTML = `${head('🎙', 'Micrófono OBS')}
          <button class="big-btn">${mic.muted ? '🔇' : '🎙'}</button>
          <div class="sub">● ${t('OBS conectado')} · ${esc(mic.name)} · ${mic.muted ? t('silenciado') : t('activo')}</div>`;
        el.querySelector('button').onclick = async () => {
          const res = await ctx.api('/api/obs/action', { method: 'POST',
            body: JSON.stringify({ action: 'mute-toggle', input: mic.name }) });
          ctx.toast(res.ok ? res.label : (res.error || t('No se pudo')));
          draw(true);
        };
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 5 === 0) draw(); });
      return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
    },
  },
  'audio-control': {
    mount(el, ctx) {
      let alive = true;
      const draw = async () => {
        const r = await ctx.api('/api/audio/status');
        if (!alive) return;
        const a = r.audio || r;
        if (!a.ok) {
          el.innerHTML = `${head('♪', 'Audio de la PC')}<div class="big mid">—</div><div class="sub">${esc(a.error || t('Solo agente local'))}</div>`;
          return;
        }
        const apps = Array.isArray(a.apps) ? a.apps : [];
        el.innerHTML = `${head('♪', 'Audio de la PC')}
          <div class="sub">${a.volume != null ? `${t('Volumen')} <b>${a.volume}%</b>` : t('Volumen sin lectura en este SO')}${a.muted ? ` · ${t('silenciado')}` : ''}${a.micMuted != null ? ` · ${t('micrófono')} ${a.micMuted ? t('silenciado') : t('activo')}` : ''}</div>
          ${a.canSetVolume ? `<input type="range" data-main-volume min="0" max="100" value="${a.volume ?? 50}" aria-label="${t('Volumen')}">` : ''}
          <div class="media-row">
            <button data-a="vol-down" aria-label="${t('Bajar volumen')}">−</button>
            <button data-a="mute-toggle" aria-label="${t('Silenciar salida')}">${a.muted ? '🔇' : '🔊'}</button>
            <button data-a="vol-up" aria-label="${t('Subir volumen')}">+</button>
            ${a.canMicMute ? `<button data-a="mic-mute-toggle" aria-label="${t('Silenciar micrófono')}">${a.micMuted ? '🎙✕' : '🎙'}</button>` : ''}
          </div>
          ${apps.length ? `<div class="sub">${t('Por aplicación')}</div><div class="knj-items">${apps.map((app) => `
            <div><span>${esc(app.name)} <b>${app.volume}%</b>${app.muted ? ` · ${t('silenciado')}` : ''}</span>
            <button data-app-mute="${app.pid}" aria-label="${t('Silenciar')} ${esc(app.name)}">${app.muted ? '🔇' : '🔊'}</button></div>
            <input type="range" data-app-volume="${app.pid}" min="0" max="100" value="${app.volume}" aria-label="${t('Volumen')} ${esc(app.name)}">`).join('')}</div>` : ''}
          ${a.note ? `<div class="sub">${esc(a.note)}</div>` : ''}`;
        const send = async (action, value, pid) => {
          const res = await ctx.api('/api/audio/action', { method: 'POST',
            body: JSON.stringify({ action, value, pid }) });
          if (!res.ok) ctx.toast(res.error || t('No se pudo'));
          draw();
        };
        el.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => send(b.dataset.a));
        const range = el.querySelector('[data-main-volume]');
        if (range) range.onchange = () => send('vol-set', Number(range.value));
        el.querySelectorAll('[data-app-volume]').forEach((input) => {
          input.onchange = () => send('app-vol-set', Number(input.value),
            Number(input.dataset.appVolume));
        });
        el.querySelectorAll('[data-app-mute]').forEach((b) => {
          b.onclick = () => send('app-mute-toggle', undefined,
            Number(b.dataset.appMute));
        });
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 10 === 0) draw(); });
      return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
    },
  },
  'local-ai-sessions': asyncWidget('✦', 'Sesiones IA locales', async (ctx) => {
    const r = await ctx.api('/api/ai/local-sessions');
    const data = r.localAi || r;
    if (!data.ok) {
      return `${head('✦', 'Sesiones IA locales')}<div class="big mid">—</div><div class="sub">${esc(data.error || t('Solo agente local'))}</div>`;
    }
    if (!data.anyFound) {
      return `${head('✦', 'Sesiones IA locales')}<div class="big mid">0</div><div class="sub">${t('No encontré sesiones de Claude Code ni Codex en esta PC.')}</div>`;
    }
    const rows = data.tools.map((tool) => {
      const when = tool.lastAtIso
        ? new Date(tool.lastAtIso).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        : '—';
      return `<div><span>${esc(tool.name)}</span><b>${tool.count}</b></div>
        <div class="sub">${tool.active ? `● ${t('{n} activa(s) ahora', { n: tool.active })} · ` : ''}${t('última')} ${when}</div>`;
    }).join('');
    return `${head('✦', 'Sesiones IA locales')}<div class="knj-items">${rows}</div>
      <div class="sub">${t('Solo metadatos: no se lee el contenido.')}</div>`;
  }, 60),
  'knj-status': asyncWidget('⬢', 'Estado KNJ', async (ctx) => {
    const r = await ctx.api('/api/knj/status');
    const knj = r.knj || r;
    if (!knj.ok) {
      return `${head('⬢', ctx.props.label || 'KNJ')}<div class="big mid">—</div><div class="sub">${esc(knj.error || t('Sin estado KNJ configurado'))}</div>`;
    }
    const items = (knj.items || []).slice(0, 10);
    return `${head('⬢', ctx.props.label || 'KNJ')}
      ${items.length ? `<div class="knj-items">${items.map((i) =>
        `<div><span>${esc(i.label)}</span><b>${esc(i.value)}</b></div>`).join('')}</div>`
        : `<div class="sub">${t('Tu JSON respondió, pero sin valores para resumir.')}</div>`}
      <div class="sub">${esc(knj.host || '')}</div>`;
  }, 60),
  // ---- v0.17.0: 65 widgets nuevos ----
  compass: orientationWidget('◎', 'Brújula', (el, s) => {
    if (s.heading == null) {
      el.innerHTML = emptyWidget('◎', 'Brújula', t('Este navegador no expone el rumbo absoluto.'));
      return;
    }
    const deg = Math.round(s.heading);
    el.innerHTML = `${head('◎', 'Brújula')}<div class="big mid">${compassPoint(deg)} ${deg}°</div>
      <div class="sub">${s.absolute ? t('Rumbo absoluto del sensor') : t('Rumbo relativo del sensor')}</div>`;
  }),
  'bubble-level': orientationWidget('◍', 'Nivel burbuja', (el, s) => {
    if (s.beta == null && s.gamma == null) {
      el.innerHTML = emptyWidget('◍', 'Nivel burbuja', t('Este navegador no expone inclinación.'));
      return;
    }
    const x = Math.round(s.gamma || 0), y = Math.round(s.beta || 0);
    const level = Math.abs(x) <= 2 && Math.abs(y) <= 2;
    el.innerHTML = `${head('◍', 'Nivel burbuja')}
      <div class="big mid ${level ? 'ok-text' : ''}">${level ? t('Nivel') : `${x}° / ${y}°`}</div>
      <div class="sub">X ${x}° · Y ${y}° · ${t('inclinación de este dispositivo')}</div>`;
  }),
  'gps-speed': gpsWidget('➤', 'Velocímetro GPS', (el, c) => {
    if (c.speed == null) {
      el.innerHTML = emptyWidget('➤', 'Velocímetro GPS', t('El GPS no expone velocidad en este dispositivo.'));
      return;
    }
    const kmh = Math.round(c.speed * 3.6);
    el.innerHTML = `${head('➤', 'Velocímetro GPS')}<div class="big mid">${kmh}<small> km/h</small></div>
      <div class="sub">${c.heading != null ? `${compassPoint(c.heading)} ${Math.round(c.heading)}° · ` : ''}${t('Precisión ±{n} m', { n: Math.round(c.accuracy) })}</div>`;
  }),
  'gps-altitude': gpsWidget('▲', 'Altímetro GPS', (el, c) => {
    if (c.altitude == null) {
      el.innerHTML = emptyWidget('▲', 'Altímetro GPS', t('El GPS no expone altitud en este dispositivo.'));
      return;
    }
    el.innerHTML = `${head('▲', 'Altímetro GPS')}<div class="big mid">${Math.round(c.altitude)}<small> m</small></div>
      <div class="sub">${c.altitudeAccuracy != null
        ? t('Precisión vertical ±{n} m', { n: Math.round(c.altitudeAccuracy) })
        : t('Sin precisión vertical expuesta')}</div>`;
  }),
  coordinates: gpsWidget('⌖', 'Coordenadas', (el, c, ctx) => {
    const text = `${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)}`;
    el.innerHTML = `${head('⌖', 'Coordenadas')}<div class="big mid">${esc(text)}</div>
      <div class="sub">${t('Precisión ±{n} m', { n: Math.round(c.accuracy) })}</div>
      <div class="btn-row"><button data-copy>${t('Copiar')}</button><button data-map>${t('Abrir mapa')}</button></div>`;
    el.querySelector('[data-copy]').onclick = () => copyText(ctx, text);
    // Excepción documentada (v0.26.0): el mapa es de la ubicación de
    // ESTE teléfono (dato del dispositivo), no un atajo a la PC; se
    // abre en el teléfono a propósito.
    el.querySelector('[data-map]').onclick = () =>
      window.open(`https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=16/${c.latitude}/${c.longitude}`, '_blank');
  }),
  'network-quality': {
    mount(el, ctx) {
      let alive = true;
      const draw = async () => {
        const d = await sharedDeviceSnapshot();
        const t0 = performance.now();
        let ping = null;
        try { await fetch('/api/health', { cache: 'no-store' }); ping = Math.round(performance.now() - t0); }
        catch { /* sin agente */ }
        if (!alive) return;
        const c = d.connection;
        el.innerHTML = `${head('⇅', 'Calidad de red')}
          <div class="big mid">${ping != null ? `${ping}<small> ms</small>` : '—'}</div>
          ${rowsHtml([
            [t('Estado'), d.online === false ? t('Sin conexión') : t('En línea')],
            [t('Tipo'), c?.type || c?.effectiveType?.toUpperCase() || t('No expuesto')],
            [t('Bajada aprox.'), c?.downlink != null ? `${c.downlink} Mb/s` : t('No expuesto')],
            ['RTT', c?.rtt != null ? `${c.rtt} ms` : t('No expuesto')],
          ])}<div class="sub">${t('Ping real hasta el agente; el resto lo estima el navegador.')}</div>`;
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 10 === 0) draw(); });
      return Object.assign(draw, { stop: () => { alive = false; unsub(); } });
    },
  },
  'device-capabilities': {
    mount(el) {
      const nav = globalThis.navigator || {};
      const caps = [
        [t('Compartir'), Boolean(nav.share)], [t('Vibración'), Boolean(nav.vibrate)],
        [t('Portapapeles'), Boolean(nav.clipboard)], ['Wake Lock', 'wakeLock' in nav],
        ['GPS', Boolean(nav.geolocation)], [t('Cámara/micrófono'), Boolean(nav.mediaDevices?.getUserMedia)],
        [t('Pantalla completa'), Boolean(document.documentElement?.requestFullscreen)],
        [t('Batería'), Boolean(nav.getBattery)], [t('Orientación'), 'DeviceOrientationEvent' in globalThis],
        [t('Notificaciones'), 'Notification' in globalThis],
      ];
      const yes = caps.filter(([, v]) => v).length;
      el.innerHTML = `${head('⬢', 'Capacidades')}<div class="big mid">${yes}<small>/${caps.length}</small></div>
        ${rowsHtml(caps.map(([name, ok]) => [name, ok ? '✓' : '—']))}
        <div class="sub">${t('Lo que este navegador expone de verdad; el resto no se inventa.')}</div>`;
    },
  },
  'input-devices': {
    mount(el, ctx) {
      let alive = true;
      const draw = async () => {
        if (!navigator.mediaDevices?.enumerateDevices) {
          el.innerHTML = emptyWidget('🎙', 'Cámaras y micrófonos', t('Este navegador no enumera dispositivos.'));
          return;
        }
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          if (!alive) return;
          const count = (kind) => devices.filter((d) => d.kind === kind).length;
          const labeled = devices.some((d) => d.label);
          el.innerHTML = `${head('🎙', 'Cámaras y micrófonos')}
            ${rowsHtml([[t('Cámaras'), count('videoinput')], [t('Micrófonos'), count('audioinput')],
              [t('Salidas de audio'), count('audiooutput')]])}
            <div class="sub">${labeled ? t('Nombres visibles con permiso concedido.')
              : t('Sin permiso, el navegador oculta los nombres pero cuenta los dispositivos.')}</div>
            <div class="btn-row"><button data-refresh>${t('Actualizar')}</button></div>`;
          el.querySelector('[data-refresh]').onclick = draw;
        } catch {
          if (alive) el.innerHTML = emptyWidget('🎙', 'Cámaras y micrófonos', t('No se pudieron enumerar dispositivos.'));
        }
      };
      draw();
      return Object.assign(draw, { stop: () => { alive = false; } });
    },
  },
  'network-interfaces': statWidget((el, s, src) => {
    const list = s?.extras?.interfaces || [];
    el.innerHTML = `${head('⇅', `${t('Interfaces')} · ${src}`)}
      ${list.length ? rowsHtml(list.slice(0, 8).map((i) =>
        [`${i.name} ${i.family}`, i.address])) : `<div class="sub">${t('Sin interfaces expuestas.')}</div>`}`;
  }),
  'disk-detail': statWidget((el, s, src) => {
    const list = s?.extras?.disks || (s?.disk ? [s.disk] : []);
    el.innerHTML = `${head('◉', `${t('Discos')} · ${src}`)}
      ${list.length ? list.slice(0, 6).map((d) => `<div class="sub"><b>${esc(d.path)}</b>
        ${d.usedPercent ?? '—'}% · ${t('Libre {libre} de {total}', { libre: gb(d.free), total: gb(d.total) })}</div>
        <div class="bar ${d.usedPercent >= 90 ? 'hot' : ''}"><i style="width:${Math.min(100, d.usedPercent || 0)}%"></i></div>`).join('')
        : `<div class="sub">${t('Sin discos expuestos por el SO.')}</div>`}`;
  }),
  'agent-process': statWidget((el, s, src) => {
    const a = s?.extras?.agent;
    if (!a) { el.innerHTML = emptyWidget('⬢', 'Proceso del agente', t('Sin datos del agente.')); return; }
    el.innerHTML = `${head('⬢', `${t('Agente')} · ${src}`)}<div class="big mid">PID ${a.pid}</div>
      ${rowsHtml([[t('Memoria'), gb(a.rss)], ['Heap', gb(a.heapUsed)],
        [t('Activo'), dur(a.uptimeSec)], ['Node', a.node]])}`;
  }),
  'logged-users': statWidget((el, s, src) => {
    const users = s?.extras?.users;
    if (!users) {
      el.innerHTML = emptyWidget('☰', 'Usuarios conectados', t('Este SO no expuso sesiones de usuario.'));
      return;
    }
    el.innerHTML = `${head('☰', `${t('Usuarios')} · ${src}`)}<div class="big mid">${users.length}</div>
      <div class="sub">${esc(users.slice(0, 6).map((u) => u.name + (u.tty ? ` (${u.tty})` : '')).join(' · ') || t('Sin sesiones visibles'))}</div>`;
  }),
  'services-status': statWidget((el, s, src) => {
    const services = s?.extras?.services;
    if (!services) {
      el.innerHTML = emptyWidget('⚙', 'Servicios activos', t('Este SO no expuso servicios en ejecución.'));
      return;
    }
    el.innerHTML = `${head('⚙', `${t('Servicios')} · ${src}`)}<div class="big mid">${services.count}</div>
      <div class="sub">${esc((services.names || []).slice(0, 8).join(' · ') || t('Sin nombres expuestos'))}</div>`;
  }),
  'listening-ports': statWidget((el, s, src) => {
    const ports = s?.extras?.ports;
    if (!ports) {
      el.innerHTML = emptyWidget('◎', 'Puertos en escucha', t('Este SO no expuso puertos en escucha.'));
      return;
    }
    el.innerHTML = `${head('◎', `${t('Puertos')} · ${src}`)}
      ${ports.length ? rowsHtml(ports.slice(0, 8).map((p) =>
        [`${p.protocol} ${p.port}`, p.process || p.address || ''])) : `<div class="sub">${t('Sin puertos visibles.')}</div>`}
      <div class="sub">${t('{n} puertos en escucha visibles', { n: ports.length })}</div>`;
  }),
  'fan-speed': statWidget((el, s, src) => {
    const fans = s?.extras?.fans;
    if (!fans?.length) {
      el.innerHTML = emptyWidget('✦', 'Ventiladores', t('Este equipo no expone RPM de ventiladores.'));
      return;
    }
    el.innerHTML = `${head('✦', `${t('Ventiladores')} · ${src}`)}
      ${rowsHtml(fans.slice(0, 6).map((f) => [f.label, `${f.rpm} RPM`]))}`;
  }),
  'system-health': statWidget((el, s, src) => {
    const h = systemHealth(s);
    if (h.score == null) {
      el.innerHTML = emptyWidget('♥', 'Salud del sistema', t('Sin métricas suficientes.'));
      return;
    }
    meter(el, '♥', `${t('Salud')} · ${src}`, h.score,
      `${t(h.label)} · ${h.parts.map((p) => `${t(p.label)} ${Math.round(p.value)}${p.label === 'Temperatura' ? '°C' : '%'}`).join(' · ')}`);
  }),
  'sun-times': {
    mount(el, ctx) {
      const { lat, lon, label } = latLon(ctx);
      const draw = () => {
        const sun = sunTimes(new Date(), lat, lon);
        if (!sun) {
          el.innerHTML = emptyWidget('☀', 'Sol hoy', t('Día o noche polar en estas coordenadas.'));
          return;
        }
        el.innerHTML = `${head('☀', `${t('Sol')} · ${label}`)}
          <div class="big mid">${sun.sunrise} → ${sun.sunset}</div>
          ${rowsHtml([[t('Mediodía solar'), sun.solarNoon],
            [t('Duración del día'), dur(sun.daylightMin * 60)]])}
          <div class="sub">${t('Calculado localmente para estas coordenadas.')}</div>`;
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 300 === 0) draw(); });
      return Object.assign(draw, { stop: unsub });
    },
  },
  'moon-phase': {
    mount(el) {
      const draw = () => {
        const moon = moonPhase();
        el.innerHTML = `${head('◐', 'Fase lunar')}<div class="big mid">${t(moon.name)}</div>
          <div class="sub">${t('{n}% iluminada · edad {edad} días', { n: moon.illumination, edad: moon.ageDays })}</div>`;
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 3600 === 0) draw(); });
      return Object.assign(draw, { stop: unsub });
    },
  },
  'day-progress': progressWidget('▰', 'Progreso del día', 'day'),
  'week-progress': progressWidget('▰', 'Progreso de la semana', 'week'),
  'month-progress': progressWidget('▰', 'Progreso del mes', 'month'),
  'age-calculator': {
    mount(el, ctx) {
      const age = exactAge(ctx.props.birth || '1990-01-01');
      if (!age) {
        el.innerHTML = emptyWidget('◷', 'Edad exacta', t('Fecha inválida: usá AAAA-MM-DD'));
        return;
      }
      el.innerHTML = `${head('◷', 'Edad exacta')}<div class="big mid">${age.years}<small> ${t('años')}</small></div>
        <div class="sub">${t('{meses} meses y {dias} días · {total} días en total',
          { meses: age.months, dias: age.days, total: age.totalDays.toLocaleString(locale()) })}</div>`;
    },
  },
  'date-difference': {
    mount(el, ctx) {
      const diff = daysBetweenDates(ctx.props.from, ctx.props.to);
      if (!diff) {
        el.innerHTML = emptyWidget('⇄', 'Días entre fechas', t('Fecha inválida: usá AAAA-MM-DD'));
        return;
      }
      el.innerHTML = `${head('⇄', 'Días entre fechas')}<div class="big mid">${diff.total}<small> ${t('días')}</small></div>
        <div class="sub">${t('{n} días laborables (lun–vie)', { n: diff.business })}<br>
        ${esc(ctx.props.from)} → ${esc(ctx.props.to)}</div>`;
    },
  },
  workweek: {
    mount(el) {
      const now = new Date();
      const day = (now.getDay() + 6) % 7; // lunes=0
      const remaining = day <= 4 ? 5 - day : 0;
      const toWeekend = day <= 4 ? 5 - day : 0;
      el.innerHTML = `${head('▦', 'Semana laboral')}
        <div class="big mid">${day >= 5 ? t('Fin de semana') : t('{n} días', { n: remaining })}</div>
        <div class="sub">${day >= 5 ? t('A descansar: la semana laboral terminó.')
          : t('Laborables contando hoy · fin de semana en {n} días', { n: toWeekend })}</div>`;
    },
  },
  'shopping-list': localListWidget('✓', 'Lista de compras', 'Agregar producto…', 'shopping'),
  'expenses-today': {
    mount(el, ctx) {
      const key = scopedStorageKey(ctx, `expenses-${ctx.id}-${todayKey()}`);
      let items = storeGet(key, []);
      if (!Array.isArray(items)) items = [];
      const currency = ctx.props.currency || '$U';
      const draw = () => {
        const total = items.reduce((acc, it) => acc + (Number(it.amount) || 0), 0);
        el.innerHTML = `${head('＄', 'Gastos de hoy')}
          <div class="big mid">${esc(currency)} ${total.toLocaleString(locale(), { maximumFractionDigits: 2 })}</div>
          <div class="ai-list">${items.slice(-5).map((it) => `<div class="ai-item">
            <span class="ai-item-main"><b>${esc(it.label)}</b></span>
            <span>${esc(currency)} ${Number(it.amount).toLocaleString(locale())}</span></div>`).join('')
            || `<div class="sub">${t('Sin gastos cargados hoy.')}</div>`}</div>
          <div class="check-add"><input data-label placeholder="${t('Concepto')}" aria-label="${t('Concepto')}">
          <input data-amount inputmode="decimal" placeholder="0" aria-label="${t('Monto')}" style="max-width:76px">
          <button data-add aria-label="${t('Agregar')}">+</button></div>`;
        const add = () => {
          const label = el.querySelector('[data-label]').value.trim();
          const amount = num(el.querySelector('[data-amount]').value, NaN);
          if (!label || !(amount > 0)) return ctx.toast(`✗ ${t('Cargá concepto y monto válido')}`);
          items.push({ label: label.slice(0, 80), amount });
          storeSet(key, items); draw();
        };
        el.querySelector('[data-add]').onclick = add;
      };
      draw();
    },
  },
  'water-intake': {
    mount(el, ctx) {
      const goal = Math.max(1, Math.round(num(ctx.props.goal, 8)) || 8);
      const key = scopedStorageKey(ctx, `water-${ctx.id}-${todayKey()}`);
      let value = Math.max(0, Number(storeGet(key, 0)) || 0);
      const draw = () => {
        el.innerHTML = `${head('◍', 'Agua diaria')}<div class="big mid">${value}<small>/${goal}</small></div>
          <div class="bar"><i style="width:${Math.min(100, value / goal * 100)}%"></i></div>
          <div class="sub">${value >= goal ? t('Meta cumplida hoy') : t('Vasos de hoy')}</div>
          <div class="btn-row"><button data-w="-1">−</button><button data-w="1">+ ${t('vaso')}</button></div>`;
        el.querySelectorAll('[data-w]').forEach((b) => b.onclick = () => {
          value = Math.max(0, value + Number(b.dataset.w));
          storeSet(key, value); draw();
        });
      };
      draw();
    },
  },
  'steps-manual': {
    mount(el, ctx) {
      const goal = Math.max(1, Math.round(num(ctx.props.goal, 8000)) || 8000);
      const key = scopedStorageKey(ctx, `steps-${ctx.id}-${todayKey()}`);
      let value = Math.max(0, Number(storeGet(key, 0)) || 0);
      const draw = () => {
        el.innerHTML = `${head('➤', 'Pasos manuales')}
          <div class="big mid">${value.toLocaleString(locale())}</div>
          <div class="bar"><i style="width:${Math.min(100, value / goal * 100)}%"></i></div>
          <div class="sub">${t('Meta {n} · cargados a mano, el navegador no los mide', { n: goal.toLocaleString(locale()) })}</div>
          <div class="btn-row"><button data-s="100">+100</button><button data-s="500">+500</button><button data-s="1000">+1000</button></div>`;
        el.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => {
          value += Number(b.dataset.s); storeSet(key, value); draw();
        });
      };
      draw();
    },
  },
  bmi: {
    mount(el, ctx) {
      let weight = num(ctx.props.weight, 75), height = num(ctx.props.height, 175);
      const draw = () => {
        const result = bmiValue(weight, height);
        el.innerHTML = `${head('♥', 'IMC')}
          <div class="big mid">${result ? result.bmi : '—'}</div>
          <div class="sub">${result ? t(result.label) : t('Cargá peso y altura válidos')}</div>
          <div class="conv-row"><input data-w inputmode="decimal" value="${weight}" aria-label="${t('Peso (kg)')}">
          <input data-h inputmode="decimal" value="${height}" aria-label="${t('Altura (cm)')}"></div>
          <div class="sub">${t('Peso kg · altura cm. No reemplaza consejo médico.')}</div>`;
        el.querySelector('[data-w]').onchange = (e) => { weight = num(e.target.value, weight); draw(); };
        el.querySelector('[data-h]').onchange = (e) => { height = num(e.target.value, height); draw(); };
      };
      draw();
    },
  },
  breathing: {
    mount(el, ctx) {
      const phaseSec = Math.max(2, Math.min(12, Math.round(num(ctx.props.seconds, 4)) || 4));
      const phases = ['Inhalá', 'Sostener', 'Exhalá', 'Sostener'];
      let running = false, elapsed = 0;
      const draw = () => {
        const phase = phases[Math.floor(elapsed / phaseSec) % 4];
        const left = phaseSec - (elapsed % phaseSec);
        el.innerHTML = `${head('◌', 'Respiración guiada')}
          <div class="big mid">${running ? `${t(phase)} ${left}` : t('Listo')}</div>
          <div class="sub">${t('{n} s por fase', { n: phaseSec })}</div>
          <div class="btn-row"><button data-toggle>${running ? t('Pausar') : t('Iniciar')}</button>
          <button data-reset>${t('Reiniciar')}</button></div>`;
        el.querySelector('[data-toggle]').onclick = () => { running = !running; draw(); };
        el.querySelector('[data-reset]').onclick = () => { running = false; elapsed = 0; draw(); };
      };
      const unsub = subscribeTick(() => {
        if (!running) return;
        elapsed += 1;
        if (elapsed % phaseSec === 0) navigator.vibrate?.(60);
        draw();
      });
      draw();
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  'meditation-timer': {
    mount(el, ctx) {
      const total = Math.max(60, Math.round(num(ctx.props.minutes, 10) * 60));
      let left = total, running = false;
      const draw = () => {
        el.innerHTML = `${head('◐', 'Meditación')}<div class="big mid">${mmss(left)}</div>
          <div class="bar"><i style="width:${Math.round((total - left) / total * 100)}%"></i></div>
          <div class="btn-row"><button data-toggle>${running ? t('Pausar') : t('Iniciar')}</button>
          <button data-reset>${t('Reiniciar')}</button></div>`;
        el.querySelector('[data-toggle]').onclick = () => { running = !running; draw(); };
        el.querySelector('[data-reset]').onclick = () => { running = false; left = total; draw(); };
      };
      const unsub = subscribeTick(() => {
        if (!running) return;
        if (--left <= 0) {
          left = 0; running = false;
          navigator.vibrate?.([250, 120, 250]);
          ctx.toast(`◐ ${t('Meditación terminada')}`);
        }
        draw();
      });
      draw();
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  'decision-wheel': {
    mount(el, ctx) {
      const options = String(ctx.props.options || 'Sí,No,Tal vez')
        .split(',').map((x) => x.trim()).filter(Boolean);
      let picked = null;
      const draw = () => {
        el.innerHTML = `${head('◎', 'Ruleta de decisiones')}
          <button class="big-btn">${esc(picked || t('Girar'))}</button>
          <div class="sub">${options.length
            ? t('{n} opciones: {lista}', { n: options.length, lista: options.join(' · ') })
            : t('Configurá opciones separadas por coma en el editor.')}</div>`;
        el.querySelector('button').onclick = () => {
          if (!options.length) return;
          const byte = crypto.getRandomValues(new Uint32Array(1))[0];
          picked = options[byte % options.length];
          navigator.vibrate?.(50); draw();
        };
      };
      draw();
    },
  },
  'name-generator': {
    mount(el, ctx) {
      const starts = ['ka', 'lo', 'mi', 'na', 'ra', 'se', 'ta', 'vi', 'zu', 'bre', 'cla', 'dro', 'fla', 'gre', 'pra', 'tri'];
      const middles = ['a', 'e', 'i', 'o', 'ia', 'io', 'au', 'ei'];
      const ends = ['bel', 'dan', 'fer', 'gon', 'lia', 'mar', 'nor', 'ra', 'sol', 'ter', 'val', 'x'];
      let names = [];
      const generate = () => {
        const pick = (arr) => arr[crypto.getRandomValues(new Uint32Array(1))[0] % arr.length];
        names = Array.from({ length: 5 }, () => {
          const raw = `${ctx.props.prefix || ''}${pick(starts)}${pick(middles)}${pick(ends)}`;
          return raw.charAt(0).toUpperCase() + raw.slice(1);
        });
      };
      const draw = () => {
        el.innerHTML = `${head('✎', 'Generador de nombres')}
          <div class="ai-list">${names.map((name, i) => `<button class="ai-item" data-name="${i}" style="text-align:left;width:100%">
            <span class="ai-item-main"><b>${esc(name)}</b><small>${t('Tocá para copiar')}</small></span></button>`).join('')
            || `<div class="sub">${t('Tocá generar para crear nombres locales.')}</div>`}</div>
          <div class="btn-row"><button data-gen>${t('Generar')}</button></div>`;
        el.querySelector('[data-gen]').onclick = () => { generate(); draw(); };
        el.querySelectorAll('[data-name]').forEach((b) => b.onclick = () =>
          copyText(ctx, names[Number(b.dataset.name)]));
      };
      generate(); draw();
    },
  },
  'morse-code': {
    mount(el, ctx) {
      let mode = 'text', value = '';
      const draw = () => {
        const output = mode === 'text' ? textToMorse(value) : morseToText(value);
        el.innerHTML = `${head('≋', 'Código Morse')}
          <textarea placeholder="${mode === 'text' ? t('Escribí texto…') : t('Escribí Morse con espacios y / entre palabras…')}">${esc(value)}</textarea>
          <div class="mono-box">${esc(output || '—')}</div>
          <div class="btn-row"><button data-mode>${mode === 'text' ? t('Morse → texto') : t('Texto → Morse')}</button>
          <button data-copy ${output ? '' : 'disabled'}>${t('Copiar')}</button></div>`;
        const area = el.querySelector('textarea');
        area.oninput = () => { value = area.value; const pos = area.selectionStart; draw();
          const next = el.querySelector('textarea'); next.focus(); next.setSelectionRange(pos, pos); };
        el.querySelector('[data-mode]').onclick = () => { mode = mode === 'text' ? 'morse' : 'text'; draw(); };
        const copy = el.querySelector('[data-copy]');
        if (copy) copy.onclick = () => copyText(ctx, output);
      };
      draw();
    },
  },
  'text-transform': {
    mount(el, ctx) {
      let value = '', mode = 'upper';
      const modes = [['upper', 'MAYÚSCULAS'], ['lower', 'minúsculas'], ['title', 'Título'],
        ['url', 'URL'], ['binary', 'Binario'], ['hex', 'Hex']];
      const draw = () => {
        const output = transformText(value, mode);
        const stats = textStats(value);
        el.innerHTML = `${head('T', 'Transformar texto')}
          <textarea placeholder="${t('Escribí acá…')}">${esc(value)}</textarea>
          <div class="conv-row"><select aria-label="${t('Transformación')}">${modes.map(([id, label]) =>
            `<option value="${id}" ${id === mode ? 'selected' : ''}>${esc(t(label))}</option>`).join('')}</select>
          <button data-copy ${output ? '' : 'disabled'}>${t('Copiar')}</button></div>
          <div class="mono-box">${esc(output || '—')}</div>
          <div class="sub">${t('{palabras} palabras · {caracteres} caracteres · {lineas} líneas',
            { palabras: stats.words, caracteres: stats.chars, lineas: stats.lines })}</div>`;
        const area = el.querySelector('textarea');
        area.oninput = () => { value = area.value; const pos = area.selectionStart; draw();
          const next = el.querySelector('textarea'); next.focus(); next.setSelectionRange(pos, pos); };
        el.querySelector('select').onchange = (e) => { mode = e.target.value; draw(); };
        const copy = el.querySelector('[data-copy]');
        if (copy) copy.onclick = () => copyText(ctx, output);
      };
      draw();
    },
  },
  'json-formatter': {
    mount(el, ctx) {
      let value = '', output = '', error = '';
      const draw = () => {
        el.innerHTML = `${head('▦', 'Formatear JSON')}
          <textarea placeholder='{"hola":"mundo"}'>${esc(value)}</textarea>
          <div class="btn-row"><button data-format>${t('Formatear')}</button>
          <button data-copy ${output ? '' : 'disabled'}>${t('Copiar')}</button></div>
          ${error ? `<div class="sub bad-text">${esc(error)}</div>` : ''}
          <div class="mono-box">${esc(output || '—')}</div>`;
        const area = el.querySelector('textarea');
        area.oninput = () => { value = area.value; };
        el.querySelector('[data-format]').onclick = () => {
          try {
            output = JSON.stringify(JSON.parse(value), null, 2);
            error = '';
          } catch (e) {
            output = '';
            error = t('JSON inválido: {error}', { error: e.message });
          }
          draw();
        };
        const copy = el.querySelector('[data-copy]');
        if (copy) copy.onclick = () => copyText(ctx, output);
      };
      draw();
    },
  },
  'weather-hourly': asyncWidget('☁', 'Clima por horas', async (ctx) => {
    const { lat, lon, label } = latLon(ctx);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
      + '&hourly=temperature_2m,precipitation_probability,weather_code&timezone=auto&forecast_days=2';
    const d = await proxyJson(ctx, url, 15 * 60000);
    const times = d.hourly?.time || [];
    const now = Date.now();
    const start = Math.max(0, times.findIndex((time) => new Date(time).getTime() >= now - 3600000));
    const rows = times.slice(start, start + 6).map((time, i) => {
      const idx = start + i;
      return [new Date(time).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }),
        `${Math.round(d.hourly.temperature_2m[idx])}°C · ${t('lluvia')} ${d.hourly.precipitation_probability?.[idx] ?? '—'}%`];
    });
    if (!rows.length) throw new Error(t('Open-Meteo no trajo horas'));
    return `${head('☁', `${t('Clima por horas')} · ${label}`)}${rowsHtml(rows)}
      <div class="sub">Open-Meteo · ${esc(d.timezone || '')}</div>`;
  }, 900),
  'air-quality': asyncWidget('◌', 'Calidad del aire', async (ctx) => {
    const { lat, lon, label } = latLon(ctx);
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}`
      + '&current=european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=auto';
    const d = await proxyJson(ctx, url, 30 * 60000);
    const c = d.current || {};
    if (c.european_aqi == null) throw new Error(t('Open-Meteo no trajo AQI'));
    const labelAqi = c.european_aqi <= 20 ? 'Buena' : c.european_aqi <= 40 ? 'Aceptable'
      : c.european_aqi <= 60 ? 'Moderada' : c.european_aqi <= 80 ? 'Mala' : 'Muy mala';
    return `${head('◌', `${t('Aire')} · ${label}`)}
      <div class="big mid">${Math.round(c.european_aqi)}<small> AQI</small></div>
      <div class="sub">${t(labelAqi)} · PM2.5 ${c.pm2_5 ?? '—'} · PM10 ${c.pm10 ?? '—'} µg/m³</div>`;
  }, 1800),
  earthquakes: asyncWidget('≋', 'Terremotos recientes', async (ctx) => {
    const { lat, lon } = latLon(ctx);
    const d = await proxyJson(ctx,
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson', 10 * 60000);
    const features = (d.features || []).map((f) => {
      const [elon, elat, depth] = f.geometry?.coordinates || [];
      const rad = Math.PI / 180;
      const dLat = (elat - lat) * rad, dLon = (elon - lon) * rad;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(elat * rad)
        * Math.sin(dLon / 2) ** 2;
      return { mag: f.properties?.mag, place: f.properties?.place, time: f.properties?.time,
        depth, km: Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))) };
    }).filter((f) => f.mag != null).sort((a, b) => a.km - b.km);
    if (!features.length) {
      return `${head('≋', 'Terremotos recientes')}<div class="big mid">0</div>
        <div class="sub">${t('Sin sismos M2.5+ en las últimas 24 h según USGS.')}</div>`;
    }
    const nearest = features[0];
    const strongest = [...features].sort((a, b) => b.mag - a.mag)[0];
    return `${head('≋', 'Terremotos recientes')}
      <div class="big mid">M${nearest.mag.toFixed(1)}<small> · ${nearest.km.toLocaleString(locale())} km</small></div>
      <div class="sub">${esc(nearest.place || '')}<br>${new Date(nearest.time).toLocaleString(locale())}
      · ${t('profundidad {n} km', { n: Math.round(nearest.depth || 0) })}<br>
      ${t('Más fuerte 24 h: M{mag} en {lugar}', { mag: strongest.mag.toFixed(1), lugar: strongest.place || '' })} · USGS</div>`;
  }, 600),
  holidays: asyncWidget('▦', 'Próximo feriado', async (ctx) => {
    const country = String(ctx.props.country || 'UY').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
    const year = new Date().getFullYear();
    let list = await proxyJson(ctx,
      `https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`, 24 * 3600000);
    let next = (Array.isArray(list) ? list : []).find((h) => h.date >= todayKey());
    if (!next) {
      list = await proxyJson(ctx,
        `https://date.nager.at/api/v3/PublicHolidays/${year + 1}/${country}`, 24 * 3600000);
      next = (Array.isArray(list) ? list : [])[0];
    }
    if (!next) throw new Error(t('Nager.Date no trajo feriados para {pais}', { pais: country }));
    const days = daysBetweenDates(todayKey(), next.date)?.total;
    return `${head('▦', `${t('Feriado')} · ${country}`)}
      <div class="big mid">${esc(next.localName || next.name)}</div>
      <div class="sub">${parseDateOnly(next.date)?.toLocaleDateString(locale(),
        { weekday: 'long', day: 'numeric', month: 'long' })} · ${days === 0 ? t('hoy') : t('en {n} días', { n: days })}</div>`;
  }, 21600),
  'public-ip': asyncWidget('◎', 'IP pública', async (ctx) => {
    const d = await proxyJson(ctx, 'https://api.ipify.org?format=json', 10 * 60000);
    if (!d.ip) throw new Error(t('ipify no trajo IP'));
    return `${head('◎', 'IP pública')}<div class="big mid">${esc(d.ip)}</div>
      <div class="sub">${t('IP que internet ve para el agente · ipify')}</div>`;
  }, 600),
  'dns-lookup': asyncWidget('⇄', 'Consulta DNS', async (ctx) => {
    const name = cleanDomain(ctx.props.name);
    const type = String(ctx.props.type || 'A').toUpperCase().replace(/[^A-Z]/g, '') || 'A';
    const d = await proxyJson(ctx,
      `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
      5 * 60000);
    const answers = d.Answer || [];
    if (!answers.length) {
      return `${head('⇄', `DNS ${type}`)}<div class="big mid">—</div>
        <div class="sub">${t('Sin registros {tipo} para {dominio}', { tipo: type, dominio: name })}</div>`;
    }
    return `${head('⇄', `DNS ${type} · ${name}`)}
      ${rowsHtml(answers.slice(0, 6).map((a) => [a.name, `${a.data} · TTL ${a.TTL}`]))}
      <div class="sub">Google Public DNS</div>`;
  }, 300),
  'domain-rdap': asyncWidget('⬢', 'Dominio RDAP', async (ctx) => {
    const domain = cleanDomain(ctx.props.domain);
    const d = await proxyJson(ctx, `https://rdap.org/domain/${encodeURIComponent(domain)}`, 3600000);
    const events = Object.fromEntries((d.events || []).map((e) => [e.eventAction, e.eventDate]));
    const expiry = events.expiration ? new Date(events.expiration) : null;
    const days = expiry ? Math.ceil((expiry - Date.now()) / 86400000) : null;
    return `${head('⬢', domain)}
      <div class="big mid">${days == null ? '—' : t('{n} días', { n: days })}</div>
      <div class="sub">${expiry ? t('Vence {fecha}', { fecha: expiry.toLocaleDateString(locale()) }) : t('RDAP no expuso vencimiento')}
      ${events.registration ? `<br>${t('Registrado {fecha}', { fecha: new Date(events.registration).toLocaleDateString(locale()) })}` : ''}
      <br>${esc((d.status || []).slice(0, 3).join(' · '))}</div>`;
  }, 3600),
  'certificate-expiry': asyncWidget('⚿', 'Certificado SSL', async (ctx) => {
    const domain = cleanDomain(ctx.props.domain);
    const list = await proxyJson(ctx,
      `https://crt.sh/?q=${encodeURIComponent(domain)}&output=json`, 3600000);
    const certs = (Array.isArray(list) ? list : [])
      .filter((c) => c.not_after && new Date(c.not_after) > new Date())
      .sort((a, b) => new Date(b.not_before) - new Date(a.not_before));
    if (!certs.length) throw new Error(t('crt.sh no trajo certificados vigentes'));
    const cert = certs[0];
    const days = Math.ceil((new Date(cert.not_after) - Date.now()) / 86400000);
    return `${head('⚿', `SSL · ${domain}`)}
      <div class="big mid ${days <= 14 ? 'bad-text' : ''}">${t('{n} días', { n: days })}</div>
      <div class="sub">${t('Vence {fecha}', { fecha: new Date(cert.not_after).toLocaleDateString(locale()) })}
      <br>${esc(cert.issuer_name || '')} · crt.sh</div>`;
  }, 3600),
  'currency-converter': asyncWidget('＄', 'Conversor de moneda', async (ctx) => {
    const amount = num(ctx.props.amount, 100);
    const from = String(ctx.props.from || 'USD').toUpperCase().replace(/[^A-Z]/g, '');
    const to = String(ctx.props.to || 'UYU').toUpperCase().replace(/[^A-Z]/g, '');
    const d = await proxyJson(ctx, `https://open.er-api.com/v6/latest/${from}`, 3600000);
    const rateValue = d.rates?.[to];
    if (!rateValue) throw new Error(t('moneda desconocida: {coin}', { coin: to }));
    return `${head('＄', `${from} → ${to}`)}
      <div class="big mid">${(amount * rateValue).toLocaleString(locale(), { maximumFractionDigits: 2 })}<small> ${to}</small></div>
      <div class="sub">${amount.toLocaleString(locale())} ${from} · 1 ${from} = ${rateValue} ${to}</div>`;
  }, 1800),
  'crypto-market': asyncWidget('₿', 'Mercado cripto', async (ctx) => {
    const list = await proxyJson(ctx,
      'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=5&page=1&price_change_percentage=24h',
      5 * 60000);
    if (!Array.isArray(list) || !list.length) throw new Error(t('CoinGecko no trajo mercado'));
    return `${head('₿', 'Mercado cripto')}
      ${rowsHtml(list.map((c) => [`${c.symbol.toUpperCase()} · ${c.name}`,
        `US$ ${c.current_price.toLocaleString(locale(), { maximumFractionDigits: c.current_price < 1 ? 4 : 0 })} ${c.price_change_percentage_24h >= 0 ? '▲' : '▼'}${Math.abs(c.price_change_percentage_24h || 0).toFixed(1)}%`]))}
      <div class="sub">CoinGecko · 24 h</div>`;
  }, 300),
  'market-index': asyncWidget('▰', 'Índice de mercado', async (ctx) => {
    const symbol = String(ctx.props.symbol || '^spx').trim().toLowerCase().replace(/[^a-z0-9.^=_-]/g, '');
    const r = await proxyGet(ctx,
      `https://stooq.com/q/l/?s=${encodeURIComponent(symbol)}&f=sd2t2ohlcv&h&e=csv`);
    const lines = String(r.body || '').trim().split('\n');
    const cols = lines[1]?.split(',') || [];
    const close = Number(cols[6]);
    if (!Number.isFinite(close)) throw new Error(t('Stooq no trajo cotización para {simbolo}', { simbolo: symbol }));
    const open = Number(cols[3]);
    const change = Number.isFinite(open) && open ? (close - open) / open * 100 : null;
    return `${head('▰', symbol.toUpperCase())}
      <div class="big mid">${close.toLocaleString(locale(), { maximumFractionDigits: 2 })}</div>
      <div class="sub">${change == null ? '' : `${change >= 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(2)}% · `}
      ${esc(cols[1] || '')} ${esc(cols[2] || '')} · Stooq</div>`;
  }, 900),
  trivia: {
    mount(el, ctx) {
      let alive = true, question = null, answered = null;
      const load = async () => {
        el.innerHTML = `${head('?', 'Trivia')}<div class="sub">${t('Cargando…')}</div>`;
        try {
          const d = await proxyJson(ctx,
            'https://opentdb.com/api.php?amount=1&type=multiple', 0);
          const item = d.results?.[0];
          if (!item) throw new Error(t('Open Trivia DB no trajo pregunta'));
          const answers = [item.correct_answer, ...(item.incorrect_answers || [])]
            .map(decodeEntities);
          for (let i = answers.length - 1; i > 0; i--) {
            const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
            [answers[i], answers[j]] = [answers[j], answers[i]];
          }
          question = { text: decodeEntities(item.question),
            correct: decodeEntities(item.correct_answer), answers,
            category: decodeEntities(item.category) };
          answered = null;
          if (alive) draw();
        } catch (e) {
          if (alive) el.innerHTML = emptyWidget('?', 'Trivia',
            t('Sin datos: {error}', { error: e.message || t('error de red') }));
        }
      };
      const draw = () => {
        el.innerHTML = `${head('?', `Trivia · ${question.category}`)}
          <div class="sub"><b>${esc(question.text)}</b></div>
          <div class="ai-list">${question.answers.map((answer) => `<button class="ai-item" data-answer="${esc(answer)}" style="text-align:left;width:100%">
            <span class="ai-item-main"><b>${esc(answer)}</b>
            ${answered ? `<small>${answer === question.correct ? `✓ ${t('Correcta')}` : answer === answered ? `✗ ${t('Tu respuesta')}` : ''}</small>` : ''}</span></button>`).join('')}</div>
          <div class="btn-row"><button data-next>${t('Otra pregunta')}</button></div>`;
        el.querySelectorAll('[data-answer]').forEach((b) => b.onclick = () => {
          answered = b.dataset.answer;
          ctx.toast(answered === question.correct ? `✓ ${t('Correcta')}` : `✗ ${t('Era: {respuesta}', { respuesta: question.correct })}`);
          draw();
        });
        el.querySelector('[data-next]').onclick = load;
      };
      load();
      return Object.assign(() => {}, { stop: () => { alive = false; } });
    },
  },
  'volume-presets': {
    mount(el, ctx) {
      let alive = true;
      const draw = async () => {
        const r = await ctx.api('/api/audio/status');
        if (!alive) return;
        const a = r.audio || r;
        if (!a.ok || !a.canSetVolume) {
          el.innerHTML = emptyWidget('♪', 'Volumen rápido',
            a.error || t('Este SO no expone volumen exacto; usá Volumen PC.'));
          return;
        }
        el.innerHTML = `${head('♪', 'Volumen rápido')}
          <div class="big mid">${a.volume ?? '—'}<small>%</small></div>
          <div class="media-row vol-row">${[0, 25, 50, 75, 100].map((v) =>
            `<button data-volume="${v}">${v}%</button>`).join('')}</div>
          <div class="sub">${t('Volumen exacto de la PC local')}</div>`;
        el.querySelectorAll('[data-volume]').forEach((b) => b.onclick = async () => {
          const out = await ctx.api('/api/audio/action', { method: 'POST',
            body: JSON.stringify({ action: 'vol-set', value: Number(b.dataset.volume) }) });
          if (!out.ok) ctx.toast(`✗ ${out.error || t('No se pudo')}`);
          draw();
        });
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 10 === 0) draw(); });
      return Object.assign(draw, { stop: () => { alive = false; unsub(); } });
    },
  },
  'text-snippets': {
    mount(el, ctx) {
      const { items, html } = snippetWidget('✎', 'Atajos de texto', ctx, ctx.props.items);
      el.innerHTML = html;
      bindSnippets(el, ctx, items);
    },
  },
  'panel-clipboard': {
    mount(el, ctx) {
      const key = scopedStorageKey(ctx, `panel-clipboard-${ctx.id}`);
      let items = storeGet(key, []);
      if (!Array.isArray(items)) items = [];
      const save = () => storeSet(key, items.slice(0, 12));
      const draw = () => {
        el.innerHTML = `${head('▤', 'Portapapeles del panel')}
          <div class="ai-list">${items.length ? items.map((item, i) =>
            `<button class="ai-item" data-item="${i}" style="text-align:left;width:100%">
              <span class="ai-item-main"><b>${esc(item)}</b><small>${t('Tocá para copiar')}</small></span></button>`).join('')
            : `<div class="sub">${t('Pegá un texto y queda guardado solo en este panel.')}</div>`}</div>
          <div class="btn-row"><button data-paste>${t('Pegar y guardar')}</button>
          ${items.length ? `<button data-clear>${t('Borrar historial')}</button>` : ''}</div>`;
        el.querySelectorAll('[data-item]').forEach((b) => b.onclick = () =>
          copyText(ctx, items[Number(b.dataset.item)]));
        el.querySelector('[data-paste]').onclick = async () => {
          try {
            const text = (await navigator.clipboard.readText()).trim().slice(0, 500);
            if (!text) return ctx.toast(`✗ ${t('Portapapeles vacío')}`);
            items = [text, ...items.filter((item) => item !== text)].slice(0, 12);
            save(); draw();
          } catch { ctx.toast(`✗ ${t('Portapapeles no disponible: revisá el permiso')}`); }
        };
        const clear = el.querySelector('[data-clear]');
        if (clear) clear.onclick = () => { items = []; save(); draw(); };
      };
      draw();
    },
  },
  'do-not-disturb': {
    mount(el, ctx) {
      const key = scopedStorageKey(ctx, `dnd-${ctx.id}`);
      let until = Number(storeGet(key, 0)) || 0;
      const draw = () => {
        const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
        el.innerHTML = `${head('◐', 'No molestar')}
          <div class="big mid">${left ? mmss(left) : t('Apagado')}</div>
          <div class="sub">${left ? t('Foco local del panel activo')
            : t('Estado local: no cambia el no molestar del sistema.')}</div>
          <div class="btn-row"><button data-toggle>${left ? t('Desactivar') : t('Activar {n} min', { n: Math.round(num(ctx.props.minutes, 30)) || 30 })}</button></div>`;
        el.querySelector('[data-toggle]').onclick = () => {
          until = left ? 0 : Date.now() + Math.max(1, num(ctx.props.minutes, 30)) * 60000;
          storeSet(key, until); draw();
        };
      };
      draw();
      const unsub = subscribeTick(draw);
      return Object.assign(draw, { stop: unsub });
    },
  },
  'quick-timers': {
    mount(el, ctx) {
      let left = 0, running = false;
      const draw = () => {
        el.innerHTML = `${head('◷', 'Temporizadores rápidos')}
          <div class="big mid">${left ? mmss(left) : '—'}</div>
          <div class="media-row vol-row">${[1, 5, 10, 25].map((m) =>
            `<button data-min="${m}">${m} min</button>`).join('')}</div>
          <div class="btn-row"><button data-toggle ${left ? '' : 'disabled'}>${running ? t('Pausar') : t('Seguir')}</button>
          <button data-reset>${t('Reiniciar')}</button></div>`;
        el.querySelectorAll('[data-min]').forEach((b) => b.onclick = () => {
          left = Number(b.dataset.min) * 60; running = true; draw();
        });
        const toggle = el.querySelector('[data-toggle]');
        if (toggle) toggle.onclick = () => { running = !running; draw(); };
        el.querySelector('[data-reset]').onclick = () => { left = 0; running = false; draw(); };
      };
      const unsub = subscribeTick(() => {
        if (!running) return;
        if (--left <= 0) {
          left = 0; running = false;
          navigator.vibrate?.([300, 100, 300]);
          ctx.toast(`⏰ ${t('Temporizador terminado')}`);
        }
        draw();
      });
      draw();
      return Object.assign(() => {}, { stop: unsub });
    },
  },
  'ai-prompt-library': {
    mount(el, ctx) {
      const { items, html } = snippetWidget('✦', 'Prompts IA', ctx, ctx.props.items);
      el.innerHTML = html;
      bindSnippets(el, ctx, items);
    },
  },
  'ai-token-estimator': {
    mount(el, ctx) {
      let value = '';
      const draw = () => {
        const est = estimateTokens(value);
        el.innerHTML = `${head('▰', 'Estimador de tokens')}
          <textarea placeholder="${t('Pegá el texto a estimar…')}">${esc(value)}</textarea>
          <div class="big mid">≈ ${est.estimate.toLocaleString(locale())}<small> tokens</small></div>
          <div class="sub">${t('Rango probable {min}–{max} · {palabras} palabras · {caracteres} caracteres',
            { min: est.low, max: est.high, palabras: est.words, caracteres: est.chars })}<br>
          ${t('Estimación local: cada modelo tokeniza distinto.')}</div>`;
        const area = el.querySelector('textarea');
        area.oninput = () => { value = area.value; const pos = area.selectionStart; draw();
          const next = el.querySelector('textarea'); next.focus(); next.setSelectionRange(pos, pos); };
      };
      draw();
    },
  },
  'mqtt-toggle': {
    mount(el, ctx) {
      let alive = true;
      const topic = ctx.props.topic || '';
      const onPayload = ctx.props.onPayload ?? 'ON';
      const offPayload = ctx.props.offPayload ?? 'OFF';
      const draw = async () => {
        if (!topic) {
          el.innerHTML = emptyWidget('⏻', ctx.props.label || 'MQTT', t('Configurá el topic en el editor'));
          return;
        }
        const r = await ctx.api(`/api/mqtt/value?topic=${encodeURIComponent(topic)}`);
        if (!alive) return;
        if (!r.configured) {
          el.innerHTML = emptyWidget('⏻', ctx.props.label || topic,
            t('Sin broker MQTT en el agente (DECK_MQTT_URL).'));
          return;
        }
        const value = r.value?.payload;
        const on = String(value) === String(onPayload);
        el.innerHTML = `${head('⏻', ctx.props.label || topic)}
          <button class="big-btn ${on ? 'on-state' : ''}">${on ? `● ${t('Encendido')}` : `○ ${t('Apagado')}`}</button>
          <div class="sub">${esc(topic)} · ${value == null ? t('esperando mensajes') : esc(value)}
          ${r.connected ? '' : ` · ${t('sin conexión')}`}</div>`;
        el.querySelector('button').onclick = async () => {
          const out = await ctx.api('/api/mqtt/publish', { method: 'POST',
            body: JSON.stringify({ topic, payload: on ? offPayload : onPayload }) });
          ctx.toast(out.ok ? `✓ ${t('Publicado en {topic}', { topic })}`
            : `✗ ${out.error || t('No se pudo publicar')}`);
          draw();
        };
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 10 === 0) draw(); });
      return Object.assign(draw, { stop: () => { alive = false; unsub(); } });
    },
  },
  'ha-dashboard': asyncWidget('⌂', 'Resumen de la casa', async (ctx) => {
    const r = await ctx.api('/api/ha/dashboard');
    if (!r.ok) {
      return emptyWidget('⌂', 'Resumen de la casa',
        r.error || t('Sin Home Assistant configurado en el agente.'));
    }
    const groups = r.groups || [];
    const lights = (r.lightsOn || []).map((e) => e.name).slice(0, 3).join(', ');
    const climate = (r.climate || [])[0];
    return `${head('⌂', 'Resumen de la casa')}
      <div class="big mid">${r.total || 0}<small> ${t('entidades')}</small></div>
      ${rowsHtml(groups.slice(0, 6).map((g) => [g.domain,
        g.on ? `${g.total} · ${g.on} on` : g.total]))}
      <div class="sub">${t('{n} encendidas · {m} no disponibles', { n: r.on || 0, m: r.unavailable || 0 })}${lights ? `<br>💡 ${esc(lights)}` : ''}${climate ? `<br>♨ ${esc(climate.name)}: ${climate.currentTemperature ?? '—'}° → ${climate.temperature ?? '—'}°` : ''}</div>`;
  }, 60),
  'slack-mentions': {
    mount(el, ctx) {
      let alive = true;
      const draw = async () => {
        const q = ctx.props.channel
          ? `?channel=${encodeURIComponent(ctx.props.channel)}` : '';
        const r = await ctx.api(`/api/slack/status${q}`);
        if (!alive) return;
        if (!r.ok || !r.configured) {
          el.innerHTML = `${head('#', 'Slack')}<div class="sub">${esc(r.error || t('Sin Slack configurado: cargá DECK_SLACK_TOKEN en el agente.'))}</div>`;
          return;
        }
        const msgs = (r.messages || []).slice(0, 5);
        el.innerHTML = `${head('#', 'Slack')}
          <div class="big mid">${r.mentions || 0}<small> ${t('menciones')}</small></div>
          <div class="ai-list">${msgs.map((m) => `<div class="ai-item">
            <span class="ai-item-main"><b>${m.mentionsMe ? '@ ' : ''}${esc(m.text)}</b>
            <small>${esc(r.team || '')} ${esc(r.channel || '')}</small></span></div>`).join('')
            || `<div class="sub">${t('Sin mensajes recientes en el canal.')}</div>`}</div>
          <div class="check-add"><input data-slack placeholder="${t('Escribir en Slack…')}" aria-label="Slack">
          <button data-send aria-label="${t('Enviar')}">➤</button></div>`;
        const send = async () => {
          const input = el.querySelector('[data-slack]');
          const text = input.value.trim();
          if (!text) return;
          const out = await ctx.api('/api/slack/send', { method: 'POST',
            body: JSON.stringify({ text, channel: ctx.props.channel || null }) });
          ctx.toast(out.ok ? `✓ ${t('Enviado a Slack')}` : `✗ ${out.error || t('No se pudo')}`);
          if (out.ok) draw();
        };
        el.querySelector('[data-send]').onclick = send;
        el.querySelector('[data-slack]').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') send();
        });
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 60 === 0) draw(); });
      return Object.assign(draw, { stop: () => { alive = false; unsub(); } });
    },
  },
  'sensors-detail': {
    mount(el, ctx) {
      const draw = (c = ctx) => {
        const sensors = c.stats?.extras?.sensors;
        const gpu = c.stats?.gpu;
        const rows = [];
        if (gpu) rows.push([gpu.name || 'GPU',
          `${gpu.utilPercent ?? '—'}% · ${gpu.temperatureC ?? '—'}°C`]);
        for (const g of sensors?.gpus || []) {
          rows.push([g.name, `${g.utilPercent ?? '—'}%${g.memUsedMB ? ` · ${g.memUsedMB}/${g.memTotalMB} MB` : ''}`]);
        }
        for (const z of [...(sensors?.thermal || []), ...(sensors?.hwmonTemps || [])].slice(0, 6)) {
          rows.push([z.label, `${z.tempC}°C`]);
        }
        for (const f of c.stats?.extras?.fans || []) rows.push([f.label, `${f.rpm} rpm`]);
        el.innerHTML = `${head('♨', 'Sensores y GPU')}
          ${rows.length ? rowsHtml(rows.slice(0, 8))
            : `<div class="sub">${t('Este sistema no expone sensores/GPU extra (en Linux se leen de /sys; NVIDIA vía nvidia-smi).')}</div>`}`;
      };
      draw();
      return draw;
    },
  },
  'addon-widget': {
    mount(el, ctx) {
      let alive = true;
      const draw = async (c = ctx) => {
        const [, addonId, widgetId] = String(ctx.type || '').split(':');
        const r = await ctx.api('/api/addons');
        if (!alive) return;
        const addon = (r.addons || []).find((a) => a.id === addonId);
        const w = addon?.widgets.find((x) => x.id === widgetId);
        if (!w) {
          el.innerHTML = `${head('✦', 'Add-on')}<div class="sub">${t('Add-on no encontrado: revisá el manifiesto en data/addons/.')}</div>`;
          return;
        }
        if (w.type === 'link') {
          el.innerHTML = `${head(w.icon || '✦', w.name)}
            <button class="big-btn" data-addon-link>${esc(w.label || t('Abrir'))}</button>
            <div class="sub">${esc(addon.name)} v${esc(addon.version)} · ${t('Abre en la PC')}</div>`;
          el.querySelector('[data-addon-link]').onclick = () =>
            openShortcutOnPc(ctx, w.url, 'addon');
        } else if (w.type === 'value') {
          const entry = c.webhooks?.[w.webhookKey];
          const value = entry?.value;
          el.innerHTML = `${head(w.icon || '✦', w.name)}
            <div class="big mid">${esc(typeof value === 'object' ? JSON.stringify(value) : String(value ?? '—'))}${w.unit ? `<small> ${esc(w.unit)}</small>` : ''}</div>
            <div class="sub">${entry ? esc(new Date(entry.at).toLocaleTimeString(locale())) : t('Esperando datos…')}</div>`;
        } else {
          el.innerHTML = `${head(w.icon || '✦', w.name)}
            <div class="sub">${esc(w.text || '')}</div>
            <div class="sub">${esc(addon.name)} v${esc(addon.version)}</div>`;
        }
      };
      draw();
      return Object.assign(draw, { stop: () => { alive = false; } });
    },
  },
  'webhook-values': {
    mount(el, ctx) {
      const draw = (c) => {
        const entries = Object.entries(c.webhooks || {})
          .sort((a, b) => new Date(b[1]?.at || 0) - new Date(a[1]?.at || 0));
        el.innerHTML = `${head('⇥', 'Valores webhook')}
          ${entries.length ? rowsHtml(entries.slice(0, 8).map(([name, entry]) => [name,
            typeof entry?.value === 'object' ? JSON.stringify(entry.value) : String(entry?.value ?? '—')]))
            : `<div class="sub">${t('Esperando datos…')}</div>`}
          <div class="sub">${t('{n} webhooks con valor', { n: entries.length })}</div>`;
      };
      draw(ctx);
      return draw;
    },
  },
  'rules-overview': asyncWidget('⚙', 'Reglas resumen', async (ctx) => {
    const [status, rulesRes] = await Promise.all([
      ctx.api('/api/automation/status'), ctx.api('/api/automation/rules')]);
    const rules = rulesRes.rules || [];
    const active = rules.filter((r) => r.enabled !== false);
    const last = (status.automation?.history || [])[0];
    return `${head('⚙', 'Reglas resumen')}
      <div class="big mid">${active.length}<small>/${rules.length} ${t('activas')}</small></div>
      ${rowsHtml([[t('Pausadas'), rules.length - active.length],
        [t('Último disparo'), last ? `${last.ruleName} ${last.ok ? '✓' : '✗'}` : '—']])}
      <div class="ai-list">${rules.slice(0, 5).map((r) => `<div class="ai-item">
        <span class="${r.enabled === false ? '' : 'ok-text'}">●</span>
        <span class="ai-item-main"><b>${esc(r.name)}</b>
        <small>${r.enabled === false ? t('Pausada') : t('Activa')}</small></span></div>`).join('')
        || `<div class="sub">${t('Sin reglas todavía: crealas en el editor → Automatización y casa')}</div>`}</div>`;
  }, 30),
  'obs-status': {
    mount(el, ctx) {
      let alive = true;
      const draw = async (force = false) => {
        const r = await obsState(ctx, force);
        if (!alive) return;
        const obs = r.obs || r;
        if (!obs.ok) {
          el.innerHTML = emptyWidget('●', 'Estado OBS', obsErrorText(obs));
          return;
        }
        el.innerHTML = `${head('●', 'Estado OBS')}
          <div class="big mid ok-text">● ${t('Conectado')}</div>
          ${rowsHtml([[t('Escena'), obs.currentScene || '—'],
            [t('Grabación'), obs.recording ? `${t('Activo')} ${obs.recordTimecode || ''}` : t('Detenido')],
            ['Stream', obs.streaming ? `${t('Activo')} ${obs.streamTimecode || ''}` : t('Detenido')]])}`;
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 5 === 0) draw(); });
      return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
    },
  },
  'obs-transition': {
    mount(el, ctx) {
      let alive = true;
      const draw = async (force = false) => {
        const r = await obsState(ctx, force);
        if (!alive) return;
        const obs = r.obs || r;
        if (!obs.ok) {
          el.innerHTML = emptyWidget('⇄', 'Transición OBS', obsErrorText(obs));
          return;
        }
        const transitions = obs.transitions || [];
        if (!transitions.length) {
          el.innerHTML = emptyWidget('⇄', 'Transición OBS', t('OBS no expuso transiciones.'));
          return;
        }
        el.innerHTML = `${head('⇄', 'Transición OBS')}
          <div class="sub">${t('Actual')}: <b>${esc(obs.currentTransition || '—')}</b></div>
          <div class="obs-scenes">${transitions.map((name) =>
            `<button data-transition="${esc(name)}" class="${name === obs.currentTransition ? 'on' : ''}">${esc(name)}</button>`).join('')}</div>
          <div class="btn-row"><button data-trigger>${t('Disparar transición')}</button></div>
          <div class="sub">${t('Disparar requiere modo estudio en OBS.')}</div>`;
        el.querySelectorAll('[data-transition]').forEach((b) => b.onclick = async () => {
          const out = await ctx.api('/api/obs/action', { method: 'POST',
            body: JSON.stringify({ action: 'transition', transition: b.dataset.transition }) });
          ctx.toast(out.ok ? out.label : (out.error || t('No se pudo')));
          draw(true);
        });
        el.querySelector('[data-trigger]').onclick = async () => {
          const out = await ctx.api('/api/obs/action', { method: 'POST',
            body: JSON.stringify({ action: 'transition-trigger' }) });
          ctx.toast(out.ok ? out.label : (out.error || t('No se pudo')));
          draw(true);
        };
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 5 === 0) draw(); });
      return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
    },
  },
  'obs-source-mute': {
    mount(el, ctx) {
      let alive = true;
      const draw = async (force = false) => {
        const r = await obsState(ctx, force);
        if (!alive) return;
        const obs = r.obs || r;
        if (!obs.ok) {
          el.innerHTML = emptyWidget('🎙', 'Fuentes OBS', obsErrorText(obs));
          return;
        }
        const sources = obs.sources || obs.mics || [];
        if (!sources.length) {
          el.innerHTML = emptyWidget('🎙', 'Fuentes OBS', t('OBS no expone fuentes de audio.'));
          return;
        }
        el.innerHTML = `${head('🎙', 'Fuentes OBS')}
          <div class="ai-list">${sources.map((source) => `<div class="ai-item">
            <span class="ai-item-main"><b>${esc(source.name)}</b>
            <small>${source.muted ? t('silenciado') : t('activo')}</small></span>
            <button data-source="${esc(source.name)}">${source.muted ? '🔇' : '🎙'}</button></div>`).join('')}</div>`;
        el.querySelectorAll('[data-source]').forEach((b) => b.onclick = async () => {
          const out = await ctx.api('/api/obs/action', { method: 'POST',
            body: JSON.stringify({ action: 'mute-toggle', input: b.dataset.source }) });
          ctx.toast(out.ok ? out.label : (out.error || t('No se pudo')));
          draw(true);
        });
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 5 === 0) draw(); });
      return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
    },
  },
  'obs-stats': {
    mount(el, ctx) {
      let alive = true;
      const draw = async () => {
        const r = await obsState(ctx);
        if (!alive) return;
        const obs = r.obs || r;
        if (!obs.ok) {
          el.innerHTML = emptyWidget('▰', 'Rendimiento OBS', obsErrorText(obs));
          return;
        }
        const s = obs.stats;
        if (!s) {
          el.innerHTML = emptyWidget('▰', 'Rendimiento OBS', t('OBS no expuso estadísticas.'));
          return;
        }
        el.innerHTML = `${head('▰', 'Rendimiento OBS')}
          <div class="big mid">${s.activeFps != null ? Math.round(s.activeFps) : '—'}<small> FPS</small></div>
          ${rowsHtml([['CPU OBS', s.cpuUsage != null ? `${s.cpuUsage.toFixed(1)}%` : '—'],
            [t('Memoria'), s.memoryUsage != null ? `${Math.round(s.memoryUsage)} MB` : '—'],
            [t('Render promedio'), s.averageFrameRenderTime != null ? `${s.averageFrameRenderTime.toFixed(1)} ms` : '—'],
            [t('Frames perdidos'), s.outputSkippedFrames ?? s.renderSkippedFrames ?? '—']])}`;
      };
      draw();
      const unsub = subscribeTick((n) => { if (n % 5 === 0) draw(); });
      return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
    },
  },
  'knj-sites-health': asyncWidget('●', 'Sitios KNJ', async (ctx) => {
    const urls = String(ctx.props.urls || 'https://tuweb.knjpro.site,https://bots.knjpro.site')
      .split(',').map((x) => x.trim()).filter((x) => /^https?:\/\//.test(x)).slice(0, 6);
    if (!urls.length) return emptyWidget('●', 'Sitios KNJ', t('Configurá URLs en el editor.'));
    const results = await Promise.all(urls.map(async (url) => {
      const r = await ctx.api(`/api/proxy?url=${encodeURIComponent(url)}`);
      return { url, up: r && r.status != null && r.status < 500,
        status: r?.status, ms: r?.ms };
    }));
    const up = results.filter((r) => r.up).length;
    return `${head('●', 'Sitios KNJ')}
      <div class="big mid ${up === results.length ? 'ok-text' : 'bad-text'}">${up}<small>/${results.length} ${t('en línea')}</small></div>
      ${rowsHtml(results.map((r) => [r.url.replace(/^https?:\/\//, ''),
        `${r.up ? '●' : '○'} ${r.status ? `HTTP ${r.status}` : t('sin respuesta')}${r.ms != null ? ` · ${r.ms} ms` : ''}`]))}`;
  }, 120),
  'knj-release': asyncWidget('⬢', 'Versión Deck KNJ', async (ctx) => {
    const r = await ctx.api('/api/update');
    const current = r.current || r.actual || '—';
    const latest = r.latest || r.ultima || null;
    const available = Boolean(r.updateAvailable || r.hayActualizacion);
    return `${head('⬢', 'Versión Deck KNJ')}
      <div class="big mid">v${esc(current)}</div>
      <div class="sub">${latest ? t('Última release: v{version}', { version: latest }) : t('Sin chequeo de release todavía')}
      ${available ? `<br><b>${t('Actualización disponible')}</b>` : latest ? `<br>${t('Estás al día')}` : ''}
      ${/* Excepción documentada (v0.26.0): enlace informativo de la
           release, no un atajo; queda en el teléfono. */''}
      ${r.url ? `<br><a href="${esc(r.url)}" target="_blank" rel="noopener">${t('Ver release')}</a>` : ''}</div>`;
  }, 3600),
  // ---- v0.24.0: lectura total de la PC (solo agente local) ----
  'pc-explorer': pcExplorerWidget('▤', 'Explorador de la PC', null),
  'pc-processes-detail': pcExplorerWidget('☰', 'Procesos detalle', 'processes'),
  'pc-installed': pcExplorerWidget('▦', 'Programas instalados', 'installed'),
  'pc-env': pcExplorerWidget('⚿', 'Variables de entorno', 'env'),
  'pc-logs': pcExplorerWidget('☰', 'Logs del sistema', 'logs'),
  'pc-registry': pcExplorerWidget('⬢', 'Registro de Windows', 'registry'),
  'pc-live': pcLiveWidget(),
  'perf-processor': perfWidget('processor'),
  'perf-graphics': perfWidget('graphics'),
  'perf-memory': perfWidget('memory'),
  'perf-network': perfWidget('network'),

};
