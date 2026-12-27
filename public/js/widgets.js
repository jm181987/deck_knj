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

import { iconSvg } from './icons.js?v=0.10.0';
import { t as tBase, locale } from './i18n.js?v=0.10.0';
import { WIDGET_PHRASES } from './i18n-widgets.js?v=0.10.0';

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
  mount(el) {
    el.innerHTML = `${head('◌', title)}<div class="big mid">…</div><div class="sub">${t('Leyendo este dispositivo…')}</div>`;
    let alive = true;
    const render = async () => { const d = await sharedDeviceSnapshot(); if (alive) draw(el, d); };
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
function deviceBatteryHistory(level) {
  const key = 'deck-device-battery-history';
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
  battery: deviceWidget('Batería', (el, d) => {
    if (!d.battery) return noData(el, '▭', 'Batería', 'La batería');
    const left = d.battery.dischargingTime
      ? ` · ${t('quedan {tiempo}', { tiempo: dur(d.battery.dischargingTime) })}` : '';
    const rows = deviceBatteryHistory(d.battery.level);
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
      const key = `deck-notes-${ctx.id}`;
      el.innerHTML = `${head('✎', 'Notas')}<textarea placeholder="${t('Escribí acá…')}">${esc(localStorage.getItem(key) || '')}</textarea>`;
      el.querySelector('textarea').addEventListener('input', (e) => localStorage.setItem(key, e.target.value));
    },
  },
  checklist: {
    mount(el, ctx) {
      const key = `deck-check-${ctx.id}`;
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
      el.innerHTML = `${head('↗', 'Atajo')}<button class="big-btn">${esc(ctx.props.label || ctx.props.url || t('Abrir'))}</button>`;
      el.querySelector('button').onclick = () => window.open(ctx.props.url, '_blank');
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
      const key = `deck-habits-${ctx.id}-${weekKey}`;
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
      const key = `deck-counter-${ctx.id}`;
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
      let sessionId = localStorage.getItem('deck-ai-session') || null;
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
          localStorage.setItem('deck-ai-session', sessionId);
          el.querySelector('.ai-model-line').textContent = `${r.providerName} · ${r.model}`;
          add('assistant', r.reply || t('Sin texto de respuesta.'));
          for (const p of r.proposals || []) {
            add('error', `⚠ ${t('La IA propuso: {label}. Aprobala o rechazala en el widget Aprobaciones de IA.', { label: p.label })}`);
          }
        };
        el.querySelector('.ai-send').onclick = send;
        input.onkeydown = (e) => { if (e.key === 'Enter') send(); };
        el.querySelector('.ai-new').onclick = () => {
          sessionId = null; localStorage.removeItem('deck-ai-session'); draw(t('Sesión nueva'));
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
      <div class="sub">${u.month} · ${t('{n} pedidos', { n: fmt(u.requests) })}${u.tokenLimit ? ` · ${t('límite {n} tokens ({pct}%)', { n: fmt(u.tokenLimit), pct: u.tokenPct })}` : ` · ${t('sin límite cargado')}`}${u.cost ? `<br>${t('Costo estimado: {moneda} {monto}', { moneda: u.cost.currency, monto: u.cost.amount })}` : ''}${warn ? `<br><b>${warn}</b>` : ''}${configured ? '' : `<br>${t('Sin clave configurada en el agente')}`}</div>`;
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
          localStorage.setItem('deck-ai-session', b.dataset.continue);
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
          if (out.ok && out.approval?.openUrl) window.open(out.approval.openUrl, '_blank');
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
    mount(el) {
      const links = [
        [t('Tu web KNJ'), 'https://tuweb.knjpro.site'],
        [t('Bots KNJ'), 'https://bots.knjpro.site'],
        ['WhatsApp KNJ', 'https://wa.me/message/W7FN2N5R5DRJI1'],
      ];
      el.innerHTML = `${head('↗', 'Accesos KNJ')}<div class="link-list">${links.map(([label, url]) =>
        `<button data-url="${url}">${label} ↗</button>`).join('')}</div>`;
      el.querySelectorAll('[data-url]').forEach((b) => b.onclick = () => window.open(b.dataset.url, '_blank'));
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
};
