// Render de widgets del panel. Para agregar uno nuevo: definilo en
// src/widgets.js (registro) y sumá acá su mount() con el mismo id.
// mount(el, ctx) puede devolver una función update(ctx) que el panel llama
// en cada refresco de stats (cada 2 s).
// ctx = { id, props, stats, webhooks, api, toast, mode }.
// mode 'public' (Coolify): los widgets de sistema son de ESTE dispositivo
// (APIs del navegador); los del agente se etiquetan «Servidor» y son
// opcionales. mode 'local' (agente en la PC): el agente es esta PC.

import { iconSvg } from './icons.js?v=0.8.0';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gb = (n) => n == null ? '—' : (n / 1e9).toFixed(1) + ' GB';
const rate = (n) => n == null ? '—' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB/s' : Math.round(n / 1e3) + ' KB/s';
const dur = (s) => s == null ? '—' : s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.floor(s % 86400 / 3600)} h`
  : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : `${Math.floor(s / 60)} min`;

const head = (icon, title) =>
  `<div class="w-head"><span class="w-icon" aria-hidden="true">${iconSvg(icon)}</span><h3>${esc(title)}</h3></div>`;

function meter(el, icon, title, percent, sub, { invert = false } = {}) {
  const hot = invert ? percent != null && percent <= 15 : percent >= 85;
  el.innerHTML = `${head(icon, title)}
    <div class="big">${percent ?? '—'}${percent == null ? '' : '<small>%</small>'}</div>
    <div class="sub">${esc(sub)}</div>
    <div class="bar ${hot ? 'hot' : ''}"><i style="width:${Math.min(100, percent ?? 0)}%"></i></div>`;
}
const sourceLabel = (ctx) => (ctx?.mode === 'public' ? 'Servidor' : 'Esta PC');
const statWidget = (pick) => ({
  mount(el, ctx) { const u = (c) => pick(el, c.stats, sourceLabel(c)); u(ctx); return u; },
});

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
    el.innerHTML = `${head('◌', title)}<div class="big mid">…</div><div class="sub">Leyendo este dispositivo…</div>`;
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
    <div class="sub">${what} no disponible en este navegador</div>`;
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
      throw new Error(r?.status ? `HTTP ${r.status}` : (r?.error || 'sin respuesta'));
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
  if (!r || r.ok === false && !r.status) throw new Error(r?.error || 'Sin respuesta');
  return r;
}
const num = (v, fallback) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
};
const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
function buttonWidget(icon, title, label, onClick, sub = '') {
  return { mount(el, ctx) {
    el.innerHTML = `${head(icon, title)}<button class="big-btn">${esc(label)}</button>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}`;
    el.querySelector('button').onclick = () => onClick(ctx, el);
  } };
}
function asyncWidget(icon, title, load, ttlSec = 300) {
  return { mount(el, ctx) {
    let alive = true;
    const render = async () => {
      try { const html = await load(ctx); if (alive) el.innerHTML = html; }
      catch (e) {
        if (alive) el.innerHTML = `${head(icon, title)}<div class="big mid">—</div><div class="sub">Sin datos: ${esc(e.message || 'error de red')}</div>`;
      }
    };
    el.innerHTML = `${head(icon, title)}<div class="big mid">…</div><div class="sub">Cargando…</div>`;
    render();
    const unsub = subscribeTick((n) => { if (n % ttlSec === 0) render(); });
    return Object.assign(() => {}, { stop: () => { alive = false; unsub(); } });
  } };
}

export const RENDERERS = {
  clock: {
    mount(el) {
      const tick = () => {
        const d = new Date();
        el.innerHTML = `${head('◷', 'Reloj')}
          <div class="big">${d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}</div>
          <div class="sub">${esc(d.toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' }))}</div>`;
      };
      tick();
      const unsub = subscribeTick(tick);
      return Object.assign(tick, { stop: unsub });
    },
  },
  battery: deviceWidget('Batería', (el, d) => {
    if (!d.battery) return noData(el, '▭', 'Batería', 'La batería');
    const left = d.battery.dischargingTime ? ` · quedan ${dur(d.battery.dischargingTime)}` : '';
    meter(el, '▭', 'Batería', d.battery.level,
      `Este dispositivo · ${d.battery.charging ? 'cargando' : `descargando${left}`}`, { invert: true });
  }),
  connection: deviceWidget('Conexión', (el, d) => {
    const c = d.connection;
    const big = d.online === false ? 'Sin conexión'
      : (c?.effectiveType ? c.effectiveType.toUpperCase() : 'En línea');
    const bits = [];
    if (c?.type) bits.push(c.type === 'wifi' ? 'Wi-Fi' : c.type);
    if (c?.downlink != null) bits.push(`↓ ${c.downlink} Mb/s aprox.`);
    if (c?.rtt != null) bits.push(`ping ${c.rtt} ms`);
    if (c?.saveData) bits.push('ahorro de datos');
    el.innerHTML = `${head('⇅', 'Conexión')}
      <div class="big mid">${esc(big)}</div>
      <div class="sub">${esc(bits.join(' · ') || 'Tipo de red no disponible en este navegador')}</div>`;
  }),
  'device-memory': deviceWidget('Equipo', (el, d) => {
    el.innerHTML = `${head('▦', 'Equipo')}
      <div class="big mid">${d.memoryGB ? `${d.memoryGB} GB` : '—'}</div>
      <div class="sub">${d.memoryGB ? 'Memoria del equipo' : 'Memoria no disponible en este navegador'}<br>${d.cores ? `${d.cores} núcleos` : 'Núcleos no disponibles'}</div>`;
  }),
  storage: deviceWidget('Almacenamiento', (el, d) => {
    if (!d.storage) return noData(el, '◉', 'Almacenamiento', 'El almacenamiento');
    meter(el, '◉', 'Almacenamiento', d.storage.percent,
      `De esta app · ${gb(d.storage.usage)} de ${gb(d.storage.quota)}`);
  }),
  screen: deviceWidget('Pantalla', (el, d) => {
    const land = String(d.orientation).startsWith('landscape');
    el.innerHTML = `${head('▯', 'Pantalla')}
      <div class="big mid">${d.screen ? `${d.screen.w}×${d.screen.h}` : '—'}</div>
      <div class="sub">${land ? 'Horizontal' : 'Vertical'}${d.dpr ? ` · densidad ${d.dpr}x` : ''}<br>Ventana ${d.viewport ? `${d.viewport.w}×${d.viewport.h}` : '—'}</div>`;
  }),
  'device-system': deviceWidget('Sistema', (el, d) => {
    el.innerHTML = `${head('⬢', 'Sistema')}
      <div class="big mid">${esc(d.model || d.platform || '—')}</div>
      <div class="sub">${esc([d.platform, d.language, d.timezone].filter(Boolean).join(' · ') || 'No disponible en este navegador')}</div>`;
  }),
  cpu: statWidget((el, s, src) => meter(el, '▦', `CPU · ${src}`, s?.cpu.percent, `${s?.cpu.cores ?? '—'} núcleos`)),
  ram: statWidget((el, s, src) => meter(el, '▤', `RAM · ${src}`, s?.ram.usedPercent,
    `${gb(s ? s.ram.total - s.ram.free : null)} de ${gb(s?.ram.total)}`)),
  disk: statWidget((el, s, src) => meter(el, '◉', `Disco · ${src}`, s?.disk?.usedPercent,
    `Libre ${gb(s?.disk?.free)} de ${gb(s?.disk?.total)}`)),
  network: statWidget((el, s, src) => {
    const ip = s?.network.addresses?.[0]?.address || '—';
    el.innerHTML = `${head('⇅', `Red · ${src}`)}<div class="big mid">${esc(ip)}</div>
      <div class="sub">↓ ${rate(s?.network.rxRate)}<br>↑ ${rate(s?.network.txRate)}</div>`;
  }),
  system: statWidget((el, s, src) => {
    el.innerHTML = `${head('⬢', `Sistema · ${src}`)}<div class="big mid">${esc(s?.system.hostname || '—')}</div>
      <div class="sub">${esc(s?.system.platform || '')} ${esc(s?.system.release || '')}<br>Encendido ${dur(s?.system.uptimeSec)}${s?.temperature ? ` · ${s.temperature.celsius} °C` : ''}</div>`;
  }),
  processes: statWidget((el, s, src) => {
    const rows = (s?.processes || []).slice(0, 6).map((p) =>
      `<tr><td>${esc(p.name)}</td><td>${p.cpu != null ? p.cpu.toFixed(1) + '%' : gb(p.mem)}</td></tr>`).join('');
    el.innerHTML = `${head('☰', `Procesos · ${src}`)}<table>${rows || '<tr><td>Sin datos</td><td></td></tr>'}</table>`;
  }),
  notes: {
    mount(el, ctx) {
      const key = `deck-notes-${ctx.id}`;
      el.innerHTML = `${head('✎', 'Notas')}<textarea placeholder="Escribí acá…">${esc(localStorage.getItem(key) || '')}</textarea>`;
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
          + `</div><div class="check-add"><input placeholder="Nueva tarea…" aria-label="Nueva tarea"><button data-add aria-label="Agregar">+</button></div>`;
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
      let left = 25 * 60, running = false, mode = 'Enfoque';
      const draw = () => {
        el.innerHTML = `${head('◐', `Pomodoro · ${mode}`)}
          <div class="big mid">${mmss(left)}</div>
          <div class="btn-row"><button data-t>${running ? 'Pausar' : 'Iniciar'}</button><button data-r>Reiniciar</button></div>`;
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
      el.innerHTML = `${head('↗', 'Atajo')}<button class="big-btn">${esc(ctx.props.label || ctx.props.url || 'Abrir')}</button>`;
      el.querySelector('button').onclick = () => window.open(ctx.props.url, '_blank');
    },
  },
  action: {
    mount(el, ctx) {
      el.innerHTML = `${head('▶', 'Acción')}<button class="big-btn">${esc(ctx.props.label || ctx.props.actionId || 'Ejecutar')}</button>`;
      el.querySelector('button').onclick = async () => {
        const r = await ctx.api(`/api/actions/${encodeURIComponent(ctx.props.actionId || '')}`, { method: 'POST' });
        ctx.toast(r.ok ? `✓ ${r.label || 'Hecho'}` : `✗ ${r.error || 'No se pudo'}`);
      };
    },
  },
  media: {
    mount(el, ctx) {
      el.innerHTML = `${head('♪', 'Media y volumen')}<div class="media-row">
        <button data-m="prev" aria-label="Anterior">⏮</button>
        <button data-m="play-pause" aria-label="Play/Pausa">⏯</button>
        <button data-m="next" aria-label="Siguiente">⏭</button>
        <button data-m="vol-down" aria-label="Bajar volumen">−</button>
        <button data-m="mute" aria-label="Silenciar">✕</button>
        <button data-m="vol-up" aria-label="Subir volumen">+</button></div>`;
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
          <div class="sub">${entry ? 'Actualizado ' + new Date(entry.at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }) : 'Esperando datos…'}</div>`;
      };
      u(ctx);
      return u;
    },
  },
  text: {
    mount(el, ctx) {
      el.innerHTML = `${head('T', ctx.props.label || 'Texto')}<div class="text-body">${esc(ctx.props.text || '')}</div>`;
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
          if (alive) el.innerHTML = `${head('◎', 'Ping')}<div class="big mid">${ms}<small> ms</small></div><div class="sub">Hasta el agente Deck KNJ</div>`;
        } catch {
          if (alive) el.innerHTML = `${head('◎', 'Ping')}<div class="big mid">—</div><div class="sub">Sin conexión con el agente</div>`;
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
    el.innerHTML = `${head('⟳', 'Orientación')}<div class="big mid">${land ? 'Horizontal' : 'Vertical'}</div>
      <div class="sub">${angle != null ? `Ángulo ${angle}° · ` : ''}${d.viewport ? `${d.viewport.w}×${d.viewport.h}` : ''}</div>`;
  }),
  geolocation: {
    mount(el, ctx) {
      const draw = (big, sub, btn) => {
        el.innerHTML = `${head('⌖', 'Ubicación')}<div class="big mid">${esc(big)}</div><div class="sub">${esc(sub)}</div>${btn ? '<div class="btn-row"><button data-g>Obtener ubicación</button></div>' : ''}`;
        const b = el.querySelector('[data-g]');
        if (b) b.onclick = () => {
          if (!navigator.geolocation) return draw('—', 'GPS no disponible en este navegador');
          draw('…', 'Buscando señal GPS…');
          navigator.geolocation.getCurrentPosition(
            (pos) => draw(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
              `Precisión ±${Math.round(pos.coords.accuracy)} m · ${new Date(pos.timestamp).toLocaleTimeString('es')}`, true),
            (err) => draw('—', err.code === 1 ? 'Permiso denegado en este dispositivo' : 'No se pudo obtener la ubicación', true),
            { timeout: 10000 });
        };
      };
      draw('GPS', 'Tocá para ver tus coordenadas', true);
    },
  },
  'wake-lock': {
    mount(el, ctx) {
      let lock = null;
      const draw = () => {
        el.innerHTML = `${head('☀', 'Pantalla')}<button class="big-btn">${lock ? '☀ Encendida' : 'Mantener encendida'}</button>
          <div class="sub">${'wakeLock' in navigator ? 'Wake Lock de este dispositivo' : 'No disponible en este navegador'}</div>`;
        el.querySelector('button').onclick = async () => {
          try {
            if (lock) { await lock.release(); lock = null; }
            else lock = await navigator.wakeLock.request('screen');
          } catch { ctx.toast('✗ No se pudo mantener la pantalla'); }
          draw();
        };
      };
      draw();
      return Object.assign(() => {}, { stop: () => lock?.release?.().catch(() => {}) });
    },
  },
  fullscreen: buttonWidget('⛶', 'Pantalla completa', '⛶ Alternar', async (ctx) => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { ctx.toast('✗ Pantalla completa no disponible'); }
  }),
  vibrate: buttonWidget('≋', 'Vibrar', '≋ Vibrar', (ctx) => {
    if (!navigator.vibrate?.([120, 60, 120])) ctx.toast('✗ Vibración no disponible en este dispositivo');
  }),
  torch: {
    mount(el, ctx) {
      let stream = null, track = null, on = false;
      const draw = () => {
        el.innerHTML = `${head('✦', 'Linterna')}<button class="big-btn">${on ? '✦ Apagar' : '✦ Encender'}</button>
          <div class="sub">Cámara trasera de este dispositivo</div>`;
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
            ctx.toast('✗ Linterna no disponible en este navegador/dispositivo');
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
        el.innerHTML = `${head('◔', 'Sesión')}<div class="big mid">${sec >= 3600 ? `${Math.floor(sec / 3600)} h ${mmss(sec % 3600)}` : mmss(sec)}</div><div class="sub">Panel abierto en este dispositivo</div>`;
      };
      draw();
      const unsub = subscribeTick(draw);
      return Object.assign(draw, { stop: unsub });
    },
  },
  // ---- Esta PC / Servidor (extra) ----
  temperature: statWidget((el, s, src) => {
    const t = s?.temperature?.celsius;
    el.innerHTML = `${head('♨', `Temperatura · ${src}`)}<div class="big mid">${t != null ? `${t}<small> °C</small>` : '—'}</div>
      <div class="sub">${t != null ? 'Sensor del equipo' : 'Este equipo no expone temperatura'}</div>`;
  }),
  gpu: statWidget((el, s, src) => {
    const g = s?.gpu;
    if (!g) {
      el.innerHTML = `${head('▩', `GPU · ${src}`)}<div class="big mid">—</div><div class="sub">Sin GPU NVIDIA detectada (nvidia-smi)</div>`;
      return;
    }
    meter(el, '▩', `GPU · ${src}`, g.percent,
      `${g.name} · ${g.memUsedMB ?? '—'}/${g.memTotalMB ?? '—'} MB${g.temperatureC != null ? ` · ${g.temperatureC} °C` : ''}`);
  }),
  'pc-battery': statWidget((el, s, src) => {
    const b = s?.pcBattery;
    if (!b) {
      el.innerHTML = `${head('▭', `Batería PC · ${src}`)}<div class="big mid">—</div><div class="sub">Este equipo no reporta batería</div>`;
      return;
    }
    meter(el, '▭', `Batería PC · ${src}`, b.percent, b.charging ? 'Cargando / conectada' : 'Descargando', { invert: true });
  }),
  load: statWidget((el, s, src) => {
    const l = s?.system.load || [];
    el.innerHTML = `${head('≣', `Carga · ${src}`)}<div class="big mid">${l[0] ?? '—'}</div>
      <div class="sub">1 min · ${l[1] ?? '—'} 5 min · ${l[2] ?? '—'} 15 min</div>`;
  }),
  uptime: statWidget((el, s, src) => {
    el.innerHTML = `${head('◔', `Uptime · ${src}`)}<div class="big mid">${dur(s?.system.uptimeSec)}</div>
      <div class="sub">${esc(s?.system.hostname || '')} encendido</div>`;
  }),
  'top-process': statWidget((el, s, src) => {
    const p = s?.processes?.[0];
    el.innerHTML = `${head('▲', `Proceso principal · ${src}`)}<div class="big mid">${esc(p?.name || '—')}</div>
      <div class="sub">${p ? (p.cpu != null ? `CPU ${p.cpu.toFixed(1)}%` : `Memoria ${gb(p.mem)}`) : 'Sin datos de procesos'}</div>`;
  }),
  traffic: statWidget((el, s, src) => {
    el.innerHTML = `${head('⇅', `Tráfico · ${src}`)}<div class="big mid">↓ ${rate(s?.network.rxRate)}</div>
      <div class="sub">↑ ${rate(s?.network.txRate)} · ${esc(s?.network.addresses?.[0]?.address || '')}</div>`;
  }),
  'cpu-model': statWidget((el, s, src) => {
    el.innerHTML = `${head('▦', `Procesador · ${src}`)}<div class="big mid">${s?.cpu.cores ?? '—'} núcleos</div>
      <div class="sub">${esc(s?.cpu.model || 'Modelo no disponible')}</div>`;
  }),
  // ---- Tiempo ----
  date: {
    mount(el) {
      const draw = () => {
        const d = new Date();
        const start = new Date(d.getFullYear(), 0, 1);
        const week = Math.ceil(((d - start) / 86400000 + start.getDay() + 1) / 7);
        el.innerHTML = `${head('▦', 'Fecha')}<div class="big mid">${d.getDate()} ${esc(d.toLocaleDateString('es', { month: 'short' }))}</div>
          <div class="sub">${esc(d.toLocaleDateString('es', { weekday: 'long' }))} · semana ${week}</div>`;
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
          <div class="sub">${laps.length ? `Vueltas: ${laps.slice(-3).map(fmt).join(' · ')}` : 'Sin vueltas'}</div>
          <div class="btn-row"><button data-t>${startAt ? 'Pausar' : 'Iniciar'}</button><button data-l>Vuelta</button><button data-r>↺</button></div>`;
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
          <div class="btn-row"><button data-t>${running ? 'Pausar' : 'Iniciar'}</button><button data-r>Reiniciar</button></div>`;
        el.querySelector('[data-t]').onclick = () => { running = !running; draw(); };
        el.querySelector('[data-r]').onclick = () => { running = false; left = total; draw(); };
      };
      const unsub = subscribeTick(() => {
        if (!running) return;
        if (--left <= 0) {
          left = 0; running = false;
          navigator.vibrate?.([300, 100, 300, 100, 300]);
          ctx.toast('⏰ Temporizador terminado');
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
        const label = ctx.props.label || 'Cuenta regresiva';
        if (Number.isNaN(target.getTime())) {
          el.innerHTML = `${head('⌛', label)}<div class="big mid">—</div><div class="sub">Fecha inválida: usá AAAA-MM-DD</div>`;
          return;
        }
        if (diff <= 0) {
          el.innerHTML = `${head('⌛', label)}<div class="big mid">¡Llegó!</div><div class="sub">${target.toLocaleDateString('es')}</div>`;
          return;
        }
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor(diff % 86400000 / 3600000);
        el.innerHTML = `${head('⌛', label)}<div class="big mid">${days}<small> días</small></div>
          <div class="sub">y ${hours} h · ${target.toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })}</div>`;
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
          const time = new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', timeZone: tz });
          const day = new Date().toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });
          el.innerHTML = `${head('◎', ctx.props.label || tz)}<div class="big mid">${time}</div><div class="sub">${esc(day)} · ${esc(tz)}</div>`;
        } catch {
          el.innerHTML = `${head('◎', 'Hora mundial')}<div class="big mid">—</div><div class="sub">Zona horaria inválida: ${esc(tz)}</div>`;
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
      let cells = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<span class="cal-dow">${x}</span>`).join('');
      for (let i = 0; i < startDay; i++) cells += '<span></span>';
      for (let day = 1; day <= days; day++) {
        cells += `<span class="${day === d.getDate() ? 'cal-today' : ''}">${day}</span>`;
      }
      el.innerHTML = `${head('▦', d.toLocaleDateString('es', { month: 'long', year: 'numeric' }))}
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
      meter(el, '▰', `Año ${d.getFullYear()}`, percent, `Quedan ${left} días`);
    },
  },
  // ---- Productividad ----
  habits: {
    mount(el, ctx) {
      const items = String(ctx.props.items || 'Entrenar,Leer,Sin azúcar')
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
            `<button class="habit-dot ${days.includes(day) ? 'on' : ''} ${day === today ? 'today' : ''}" data-h="${i}" data-d="${day}" aria-label="${esc(item)} día ${day + 1}">${'LMXJVSD'[day]}</button>`).join('');
          return `<div class="habit-row"><span>${esc(item)}</span><div class="habit-dots">${dots}</div></div>`;
        }).join('');
        el.innerHTML = `${head('✓', 'Hábitos')}<div class="habits">${rows}</div>
          <div class="sub">Semana del ${monday.toLocaleDateString('es', { day: 'numeric', month: 'short' })}</div>`;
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
        el.innerHTML = `${head('＋', ctx.props.label || 'Contador')}<div class="big mid">${value}</div>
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
        el.innerHTML = `${head('⚄', 'Dado')}<button class="big-btn dice-btn">${value ? faces[value - 1] : '⚄ Tirar'}</button>
          <div class="sub">${value ? `Salió ${value} · tocá para tirar de nuevo` : 'Tocá para tirar'}</div>`;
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
        el.innerHTML = `${head('◍', 'Moneda')}<button class="big-btn">${value || '◍ Tirar'}</button>
          <div class="sub">${value ? 'Tocá para tirar de nuevo' : 'Cara o cruz'}</div>`;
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
            if (!/^[\d+\-*/.() ]+$/.test(safe) || !safe.trim()) { draw('Error'); expr = ''; return; }
            try {
              const value = Function(`"use strict"; return (${safe})`)();
              expr = Number.isFinite(value) ? String(Math.round(value * 1e10) / 1e10) : '';
              draw(expr || 'Error');
            } catch { expr = ''; draw('Error'); }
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
          <div class="conv-row"><input inputmode="decimal" value="${esc(value)}" aria-label="Valor">
          <select aria-label="Conversión">${units.map(([label], i) =>
            `<option value="${i}" ${i === sel ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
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
          <div class="mono-box">${esc(value || 'Tocá generar')}</div>
          <div class="btn-row"><button data-g>Generar</button><button data-c ${value ? '' : 'disabled'}>Copiar</button></div>`;
        el.querySelector('[data-g]').onclick = () => {
          const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*?';
          const bytes = crypto.getRandomValues(new Uint8Array(18));
          value = [...bytes].map((b) => chars[b % chars.length]).join('');
          draw();
        };
        const copy = el.querySelector('[data-c]');
        if (copy) copy.onclick = async () => {
          try { await navigator.clipboard.writeText(value); ctx.toast('✓ Contraseña copiada'); }
          catch { ctx.toast('✗ No se pudo copiar'); }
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
          <div class="mono-box">${esc(value || 'Tocá generar')}</div>
          <div class="btn-row"><button data-g>Generar</button><button data-c ${value ? '' : 'disabled'}>Copiar</button></div>`;
        el.querySelector('[data-g]').onclick = () => { value = crypto.randomUUID(); draw(); };
        const copy = el.querySelector('[data-c]');
        if (copy) copy.onclick = async () => {
          try { await navigator.clipboard.writeText(value); ctx.toast('✓ UUID copiado'); }
          catch { ctx.toast('✗ No se pudo copiar'); }
        };
      };
      draw();
    },
  },
  'qr-code': asyncWidget('▞', 'QR', async (ctx) => {
    const text = ctx.props.text || 'https://tuweb.knjpro.site';
    const r = await ctx.api(`/api/qr?text=${encodeURIComponent(text)}`);
    if (!r.ok) throw new Error(r.error || 'No se pudo generar');
    return `${head('▞', ctx.props.label || 'QR')}<div class="qr-widget">${r.svg}</div>
      <div class="sub">${esc(text)}</div>`;
  }, 3600),
  image: {
    mount(el, ctx) {
      el.innerHTML = `${head('▧', ctx.props.label || 'Imagen')}
        ${ctx.props.url ? `<img class="widget-img" src="${esc(ctx.props.url)}" alt="${esc(ctx.props.label || 'Imagen')}" loading="lazy">`
          : '<div class="sub">Configurá la URL de la imagen en el editor.</div>'}`;
      const img = el.querySelector('img');
      if (img) img.onerror = () => { img.replaceWith(Object.assign(document.createElement('div'),
        { className: 'sub', textContent: 'No se pudo cargar la imagen.' })); };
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
    return `${head('☁', `Clima · ${ctx.props.label || 'Rivera'}`)}
      <div class="big">${Math.round(c.temperature_2m)}<small> °C</small></div>
      <div class="sub">${esc(codes[c.weather_code] || '—')} · máx ${Math.round(daily.temperature_2m_max?.[0])}° mín ${Math.round(daily.temperature_2m_min?.[0])}°<br>
      Humedad ${c.relative_humidity_2m}% · viento ${Math.round(c.wind_speed_10m)} km/h · lluvia ${daily.precipitation_probability_max?.[0] ?? '—'}%</div>`;
  }, 900),
  crypto: asyncWidget('₿', 'Cripto', async (ctx) => {
    const coin = (ctx.props.coin || 'bitcoin').toLowerCase().replace(/[^a-z0-9-]/g, '');
    const d = await proxyJson(ctx, `https://api.coingecko.com/api/v3/simple/price?ids=${coin}&vs_currencies=usd&include_24hr_change=true`, 5 * 60000);
    const entry = d[coin];
    if (!entry) throw new Error(`moneda desconocida: ${coin}`);
    const change = entry.usd_24h_change;
    return `${head('₿', coin)}<div class="big mid">US$ ${entry.usd.toLocaleString('es', { maximumFractionDigits: entry.usd < 1 ? 4 : 0 })}</div>
      <div class="sub">${change != null ? `${change >= 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(1)}% en 24 h` : ''} · CoinGecko</div>`;
  }, 300),
  fx: asyncWidget('$', 'Cotización', async (ctx) => {
    const from = (ctx.props.from || 'USD').toUpperCase().replace(/[^A-Z]/g, '');
    const to = (ctx.props.to || 'UYU').toUpperCase().replace(/[^A-Z]/g, '');
    const d = await proxyJson(ctx, `https://open.er-api.com/v6/latest/${from}`, 60 * 60000);
    const rateValue = d.rates?.[to];
    if (!rateValue) throw new Error(`moneda desconocida: ${to}`);
    return `${head('$', `${from} → ${to}`)}<div class="big mid">${rateValue.toLocaleString('es', { maximumFractionDigits: 2 })}</div>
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
    if (!atom.length) throw new Error('el feed no trajo titulares');
    return `${head('☰', ctx.props.label || 'Titulares')}
      <div class="rss-list">${atom.map((t) => `<p>${esc(t)}</p>`).join('')}</div>`;
  }, 900),
  'site-status': asyncWidget('●', 'Estado', async (ctx) => {
    const url = ctx.props.url || 'https://tuweb.knjpro.site';
    const r = await ctx.api(`/api/proxy?url=${encodeURIComponent(url)}`);
    const up = r && r.status != null && r.status < 500;
    return `${head('●', ctx.props.label || url)}
      <div class="big mid ${up ? 'ok-text' : 'bad-text'}">${up ? '● En línea' : '● Caído'}</div>
      <div class="sub">${r?.status ? `HTTP ${r.status} · ` : ''}${r?.ms != null ? `${r.ms} ms` : 'sin respuesta'} · ${esc(url.replace(/^https?:\/\//, ''))}</div>`;
  }, 120),
  'github-repo': asyncWidget('⑂', 'GitHub', async (ctx) => {
    const repo = (ctx.props.repo || 'jm181987/deck_knj').replace(/[^a-zA-Z0-9_.\/-]/g, '');
    const d = await proxyJson(ctx, `https://api.github.com/repos/${repo}`, 15 * 60000);
    return `${head('⑂', d.full_name || repo)}
      <div class="big mid">★ ${d.stargazers_count ?? '—'}</div>
      <div class="sub">${d.open_issues_count ?? '—'} issues abiertas · push ${new Date(d.pushed_at).toLocaleDateString('es')}<br>${esc(d.description || '')}</div>`;
  }, 900),
  // ---- Control (extra) ----
  macro: {
    mount(el, ctx) {
      el.innerHTML = `${head('≫', 'Macro')}<button class="big-btn">${esc(ctx.props.label || 'Ejecutar macro')}</button>
        <div class="sub">${esc(ctx.props.actionIds || 'Configurá los ids en el editor')}</div>`;
      el.querySelector('button').onclick = async () => {
        const ids = String(ctx.props.actionIds || '').split(',').map((x) => x.trim()).filter(Boolean);
        if (!ids.length) return ctx.toast('✗ Macro sin acciones configuradas');
        let ok = 0;
        for (const id of ids) {
          const r = await ctx.api(`/api/actions/${encodeURIComponent(id)}`, { method: 'POST' });
          if (r.ok) ok += 1;
        }
        ctx.toast(ok === ids.length ? `✓ Macro completa (${ok}/${ids.length})` : `✗ Macro: ${ok}/${ids.length} acciones`);
      };
    },
  },
  'media-play': {
    mount(el, ctx) {
      el.innerHTML = `${head('⏯', 'Media PC')}<button class="big-btn media-big">⏯</button><div class="sub">Play / pausa en la PC</div>`;
      el.querySelector('button').onclick = async () => {
        const r = await ctx.api('/api/media/play-pause', { method: 'POST' });
        if (!r.ok) ctx.toast(`✗ ${r.error}`);
      };
    },
  },
  volume: {
    mount(el, ctx) {
      el.innerHTML = `${head('♪', 'Volumen PC')}<div class="media-row vol-row">
        <button data-m="vol-down" aria-label="Bajar volumen">−</button>
        <button data-m="mute" aria-label="Silenciar">✕</button>
        <button data-m="vol-up" aria-label="Subir volumen">+</button></div>`;
      el.querySelectorAll('[data-m]').forEach((b) => b.onclick = async () => {
        const r = await ctx.api(`/api/media/${b.dataset.m}`, { method: 'POST' });
        if (!r.ok) ctx.toast(`✗ ${r.error}`);
      });
    },
  },
  'webhook-post': {
    mount(el, ctx) {
      el.innerHTML = `${head('⇥', 'Webhook')}<button class="big-btn">${esc(ctx.props.label || 'Enviar')}</button>
        <div class="sub">${esc(ctx.props.url || 'Configurá la URL en el editor')}</div>`;
      el.querySelector('button').onclick = async () => {
        if (!/^https?:\/\//.test(ctx.props.url || '')) return ctx.toast('✗ URL de webhook inválida');
        try {
          const res = await fetch(ctx.props.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: ctx.props.body || JSON.stringify({ source: 'deck-knj', at: new Date().toISOString() }),
          });
          ctx.toast(res.ok ? '✓ Webhook enviado' : `✗ Webhook HTTP ${res.status}`);
        } catch { ctx.toast('✗ No se pudo enviar el webhook'); }
      };
    },
  },
  clipboard: {
    mount(el, ctx) {
      let value = '';
      const draw = () => {
        el.innerHTML = `${head('▤', 'Portapapeles')}
          <div class="mono-box">${esc(value || 'Tocá pegar para leerlo')}</div>
          <div class="btn-row"><button data-p>Pegar</button><button data-c ${value ? '' : 'disabled'}>Copiar</button></div>`;
        el.querySelector('[data-p]').onclick = async () => {
          try { value = (await navigator.clipboard.readText()).slice(0, 500) || '(vacío)'; }
          catch { ctx.toast('✗ Portapapeles no disponible: revisá el permiso'); }
          draw();
        };
        const copy = el.querySelector('[data-c]');
        if (copy) copy.onclick = async () => {
          try { await navigator.clipboard.writeText(value); ctx.toast('✓ Copiado'); }
          catch { ctx.toast('✗ No se pudo copiar'); }
        };
      };
      draw();
    },
  },
  share: buttonWidget('↗', 'Compartir', '↗ Compartir', async (ctx) => {
    const text = ctx.props.text || 'https://tuweb.knjpro.site';
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); ctx.toast('✓ Copiado para compartir'); }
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
          <div class="ai-row"><input class="ai-input" placeholder="Escribí a la IA…" aria-label="Mensaje para la IA">
          <button class="ai-send">Enviar</button></div>
          <div class="ai-row small"><button class="ai-new">+ Nueva sesión</button>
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
              ? 'Sin clave configurada en el agente. Cargá DECK_AI_API_KEY y DECK_AI_MODEL en Coolify o en el entorno del agente.'
              : (r.error || 'No se pudo hablar con la IA.'));
            return;
          }
          sessionId = r.sessionId;
          localStorage.setItem('deck-ai-session', sessionId);
          el.querySelector('.ai-model-line').textContent = `${r.providerName} · ${r.model}`;
          add('assistant', r.reply || 'Sin texto de respuesta.');
          for (const p of r.proposals || []) {
            add('error', `⚠ La IA propuso: ${p.label}. Aprobala o rechazala en el widget Aprobaciones de IA.`);
          }
        };
        el.querySelector('.ai-send').onclick = send;
        input.onkeydown = (e) => { if (e.key === 'Enter') send(); };
        el.querySelector('.ai-new').onclick = () => {
          sessionId = null; localStorage.removeItem('deck-ai-session'); draw('Sesión nueva');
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
    const warn = u.level === 'limit' ? '⛔ Cuota mensual alcanzada'
      : u.level === 'warn' ? '⚠ Cerca del límite mensual' : '';
    const fmt = (n) => (n || 0).toLocaleString('es');
    return `${head('▰', 'Cuota de IA')}
      <div class="big mid">${fmt(u.totalTokens)}<small> tokens</small></div>
      <div class="bar ${u.level !== 'ok' ? 'hot' : ''}"><i style="width:${Math.min(100, pct)}%"></i></div>
      <div class="sub">${u.month} · ${fmt(u.requests)} pedidos${u.tokenLimit ? ` · límite ${fmt(u.tokenLimit)} tokens (${u.tokenPct}%)` : ' · sin límite cargado'}${u.cost ? `<br>Costo estimado: ${u.cost.currency} ${u.cost.amount}` : ''}${warn ? `<br><b>${warn}</b>` : ''}${configured ? '' : '<br>Sin clave configurada en el agente'}</div>`;
  }, 60),
  'ai-status': {
    mount(el, ctx) {
      const draw = async () => {
        el.innerHTML = `${head('●', 'Proveedores IA')}<div class="sub">Consultando…</div>`;
        const r = await ctx.api('/api/ai/health');
        const list = r.health || [];
        if (!list.length) {
          el.innerHTML = `${head('●', 'Proveedores IA')}
            <div class="big mid">—</div>
            <div class="sub">Sin clave configurada en el agente. Cargá DECK_AI_API_KEY y DECK_AI_MODEL en Coolify o en el entorno del agente.</div>`;
          return;
        }
        el.innerHTML = `${head('●', 'Proveedores IA')}
          <div class="ai-list">${list.map((h) => `<div class="ai-item">
            <span class="${h.ok ? 'ok-text' : 'bad-text'}">●</span>
            <span class="ai-item-main"><b>${esc(h.name)}</b><small>${h.configured
              ? (h.ok ? `OK · ${h.latencyMs} ms` : `${esc(h.code)} · ${esc(h.error || '')}`)
              : 'Sin clave configurada'}</small></span></div>`).join('')}</div>
          <button class="ai-ping" title="Probar ahora">↻</button>`;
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
            <small>${esc(s.model || '')} · ${s.messages} mensajes</small></span>
            <button data-continue="${s.id}" title="Continuar en el chat">▶</button>
            <button data-rename="${s.id}" title="Renombrar">✎</button>
            <button data-del="${s.id}" title="Borrar">✕</button></div>`).join('')
            : '<div class="sub">Todavía no hay sesiones. Hablá desde el widget Chat con IA.</div>'}</div>`;
        el.querySelectorAll('[data-continue]').forEach((b) => b.onclick = () => {
          localStorage.setItem('deck-ai-session', b.dataset.continue);
          ctx.toast('Sesión lista: abrí el widget Chat con IA');
        });
        el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
          await ctx.api(`/api/ai/sessions/${b.dataset.del}`, { method: 'DELETE' });
          draw();
        });
        el.querySelectorAll('[data-rename]').forEach((b) => b.onclick = async () => {
          const name = prompt('Nombre de la sesión');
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
        const kindLabel = { open_url: 'Abrir URL', run_action: 'Acción permitida', webhook: 'Webhook', automation: 'Regla de automatización' };
        el.innerHTML = `${head('✓', 'Aprobaciones de IA')}
          <div class="ai-list">${list.length ? list.map((a) => `<div class="ai-item col">
            <span class="ai-item-main"><b>${esc(a.label)}</b>
            <small>${kindLabel[a.kind] || a.kind}${a.url ? ` · ${esc(a.url)}` : ''}${a.actionId ? ` · ${esc(a.actionId)}` : ''}</small></span>
            <span class="ai-row"><button class="ai-approve" data-approve="${a.id}">✓ Aprobar</button>
            <button data-reject="${a.id}">✕ Rechazar</button></span></div>`).join('')
            : '<div class="sub">Nada pendiente. La IA nunca ejecuta acciones sensibles sin tu aprobación.</div>'}</div>`;
        const decide = async (id, decision) => {
          const out = await ctx.api(`/api/ai/approvals/${id}/decide`,
            { method: 'POST', body: JSON.stringify({ decision }) });
          if (out.ok && out.approval?.openUrl) window.open(out.approval.openUrl, '_blank');
          ctx.toast(out.ok ? (out.approval.result || 'Listo') : (out.error || 'Error'));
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
      <div class="big mid">${a.enabled ?? 0}<small>/${a.rules ?? 0} reglas</small></div>
      <div class="sub">${a.rules ? 'Reglas activas en el agente' : 'Sin reglas todavía: crealas en el editor → Automatización y casa'}${last ? `<br>Último: ${esc(last.ruleName)} · ${last.ok ? '✓' : '✗'} ${esc(last.detail || '')}` : ''}</div>`;
  }, 30),
  'automation-history': asyncWidget('☰', 'Historial de reglas', async (ctx) => {
    const r = await ctx.api('/api/automation/history');
    const list = (r.history || []).slice(0, 6);
    return `${head('☰', 'Historial de reglas')}
      <div class="ai-list">${list.length ? list.map((h) => `<div class="ai-item">
        <span class="${h.ok ? 'ok-text' : 'bad-text'}">●</span>
        <span class="ai-item-main"><b>${esc(h.ruleName)}</b>
        <small>${new Date(h.at).toLocaleString('es', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${esc(h.reason || '')} · ${esc(h.detail || '')}</small></span></div>`).join('')
        : '<div class="sub">Todavía no se disparó ninguna regla.</div>'}</div>`;
  }, 30),
  'rule-run': {
    mount(el, ctx) {
      el.innerHTML = `${head('▶', 'Regla')}<button class="big-btn">${esc(ctx.props.label || 'Ejecutar regla')}</button>
        <div class="sub">${ctx.props.ruleId ? 'Dispara la regla ahora' : 'Elegí la regla en el editor'}</div>`;
      el.querySelector('button').onclick = async () => {
        if (!ctx.props.ruleId) return ctx.toast('✗ Elegí la regla en el editor');
        const r = await ctx.api(`/api/automation/rules/${encodeURIComponent(ctx.props.ruleId)}/run`, { method: 'POST' });
        ctx.toast(r.pendingApproval ? '⚠ Esperando tu aprobación'
          : r.ok ? `✓ ${r.label || 'Regla ejecutada'}` : `✗ ${r.error || 'No se pudo'}`);
      };
    },
  },
  notifications: asyncWidget('🔔', 'Notificaciones', async (ctx) => {
    const r = await ctx.api('/api/automation/notifications');
    const list = (r.notifications || []).slice(0, 6);
    return `${head('🔔', 'Notificaciones')}
      <div class="ai-list">${list.length ? list.map((n) => `<div class="ai-item">
        <span class="ai-item-main"><b>${esc(n.message || n.detail || '')}</b>
        <small>${esc(n.ruleName || '')} · ${new Date(n.at).toLocaleString('es', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small></span></div>`).join('')
        : '<div class="sub">Sin avisos. Las reglas con acción «Notificar» aparecen acá.</div>'}</div>`;
  }, 30),
  'mqtt-status': asyncWidget('⇄', 'MQTT', async (ctx) => {
    const r = await ctx.api('/api/mqtt/status');
    const m = r.mqtt || {};
    if (!m.configured) {
      return `${head('⇄', 'MQTT')}<div class="big mid">—</div>
        <div class="sub">Sin broker configurado en el agente. Cargá DECK_MQTT_URL y DECK_MQTT_TOPICS en Coolify o en el entorno del agente.</div>`;
    }
    return `${head('⇄', 'MQTT')}
      <div class="big mid ${m.connected ? 'ok-text' : 'bad-text'}">${m.connected ? '● Conectado' : '● Sin conexión'}</div>
      <div class="sub">${esc(m.host)}:${m.port} · ${m.subscriptions?.length || 0} topics${m.lastError ? `<br>${esc(m.lastError)}` : ''}</div>`;
  }, 30),
  'mqtt-value': asyncWidget('⇥', 'MQTT', async (ctx) => {
    const topic = ctx.props.topic || '';
    if (!topic) return `${head('⇥', ctx.props.label || 'MQTT')}<div class="big mid">—</div><div class="sub">Configurá el topic en el editor</div>`;
    const r = await ctx.api(`/api/mqtt/value?topic=${encodeURIComponent(topic)}`);
    if (!r.configured) {
      return `${head('⇥', ctx.props.label || topic)}<div class="big mid">—</div>
        <div class="sub">Sin broker MQTT en el agente (DECK_MQTT_URL).</div>`;
    }
    const v = r.value;
    return `${head('⇥', ctx.props.label || topic)}
      <div class="big mid">${esc(v ? v.payload : '—')}</div>
      <div class="sub">${esc(topic)}${v ? ` · ${new Date(v.at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}` : ' · esperando mensajes'}${r.connected ? '' : ' · sin conexión'}</div>`;
  }, 10),
  'mqtt-publish': {
    mount(el, ctx) {
      el.innerHTML = `${head('⇤', 'MQTT')}<button class="big-btn">${esc(ctx.props.label || 'Publicar')}</button>
        <div class="sub">${esc(ctx.props.topic || 'Configurá el topic en el editor')}${ctx.props.payload ? ` = ${esc(ctx.props.payload)}` : ''}</div>`;
      el.querySelector('button').onclick = async () => {
        if (!ctx.props.topic) return ctx.toast('✗ Configurá el topic en el editor');
        const r = await ctx.api('/api/mqtt/publish', { method: 'POST',
          body: JSON.stringify({ topic: ctx.props.topic, payload: ctx.props.payload ?? 'ON' }) });
        ctx.toast(r.ok ? `✓ Publicado en ${ctx.props.topic}` : `✗ ${r.error || 'No se pudo publicar'}`);
      };
    },
  },
  'ha-status': asyncWidget('⌂', 'Home Assistant', async (ctx) => {
    const r = await ctx.api('/api/ha/status');
    const h = r.ha || {};
    if (!h.configured) {
      return `${head('⌂', 'Home Assistant')}<div class="big mid">—</div>
        <div class="sub">Sin configurar en el agente. Cargá DECK_HA_URL y DECK_HA_TOKEN en Coolify o en el entorno del agente.</div>`;
    }
    return `${head('⌂', 'Home Assistant')}
      <div class="big mid ${h.ok ? 'ok-text' : 'bad-text'}">${h.ok ? '● En línea' : '● Sin respuesta'}</div>
      <div class="sub">${esc(h.host || '')}${h.error ? `<br>${esc(h.error)}` : ''}</div>`;
  }, 60),
  'ha-entity': asyncWidget('⌂', 'Casa', async (ctx) => {
    const id = ctx.props.entityId || '';
    if (!id) return `${head('⌂', ctx.props.label || 'Casa')}<div class="big mid">—</div><div class="sub">Elegí la entidad en el editor</div>`;
    const r = await ctx.api(`/api/ha/state/${encodeURIComponent(id)}`);
    if (!r.ok) return `${head('⌂', ctx.props.label || id)}<div class="big mid">—</div><div class="sub">${esc(r.error || 'Sin datos')}</div>`;
    const e = r.entity;
    return `${head('⌂', ctx.props.label || e.name)}
      <div class="big mid">${esc(e.state)}${e.unit ? `<small> ${esc(e.unit)}</small>` : ''}</div>
      <div class="sub">${esc(e.entityId)}</div>`;
  }, 15),
  'ha-switch': {
    mount(el, ctx) {
      const draw = async () => {
        const id = ctx.props.entityId || '';
        if (!id) { el.innerHTML = `${head('⏻', ctx.props.label || 'Interruptor')}<div class="sub">Elegí la entidad en el editor</div>`; return; }
        const r = await ctx.api(`/api/ha/state/${encodeURIComponent(id)}`);
        const e = r.entity;
        const on = e?.state === 'on';
        el.innerHTML = `${head('⏻', ctx.props.label || e?.name || id)}
          <button class="big-btn ${on ? 'on-state' : ''}">${r.ok ? (on ? '● Encendido' : '○ Apagado') : '—'}</button>
          <div class="sub">${r.ok ? esc(id) : esc(r.error || 'Sin datos')}</div>`;
        el.querySelector('button').onclick = async () => {
          const out = await ctx.api('/api/ha/service', { method: 'POST',
            body: JSON.stringify({ entityId: id, service: 'toggle' }) });
          if (!out.ok) ctx.toast(`✗ ${out.error || 'No se pudo'}`);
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
        if (!id) { el.innerHTML = `${head('💡', ctx.props.label || 'Luz')}<div class="sub">Elegí la entidad en el editor</div>`; return; }
        const r = await ctx.api(`/api/ha/state/${encodeURIComponent(id)}`);
        const e = r.entity;
        const on = e?.state === 'on';
        el.innerHTML = `${head('💡', ctx.props.label || e?.name || id)}
          <div class="ai-row"><button class="big-btn ${on ? 'on-state' : ''}" data-toggle>${r.ok ? (on ? '● Encendida' : '○ Apagada') : '—'}</button></div>
          <div class="media-row vol-row">
            <button data-bright="25">25%</button><button data-bright="50">50%</button>
            <button data-bright="75">75%</button><button data-bright="100">100%</button>
          </div>
          <div class="sub">${r.ok ? `${esc(id)}${e.brightness != null ? ` · brillo ${e.brightness}%` : ''}` : esc(r.error || 'Sin datos')}</div>`;
        const call = async (service, extra = {}) => {
          const out = await ctx.api('/api/ha/service', { method: 'POST',
            body: JSON.stringify({ entityId: id, service, ...extra }) });
          if (!out.ok) ctx.toast(`✗ ${out.error || 'No se pudo'}`);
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
      el.innerHTML = `${head('✦', 'Escena HA')}<button class="big-btn">${esc(ctx.props.label || 'Activar')}</button>
        <div class="sub">${esc(ctx.props.entityId || 'Elegí la escena/script en el editor')}</div>`;
      el.querySelector('button').onclick = async () => {
        if (!ctx.props.entityId) return ctx.toast('✗ Elegí la escena/script en el editor');
        const r = await ctx.api('/api/ha/service', { method: 'POST',
          body: JSON.stringify({ entityId: ctx.props.entityId, service: 'turn_on' }) });
        ctx.toast(r.ok ? '✓ Activado' : `✗ ${r.error || 'No se pudo'}`);
      };
    },
  },
  'ha-climate': asyncWidget('♨', 'Clima HA', async (ctx) => {
    const id = ctx.props.entityId || '';
    if (!id) return `${head('♨', ctx.props.label || 'Clima')}<div class="big mid">—</div><div class="sub">Elegí el termostato en el editor</div>`;
    const r = await ctx.api(`/api/ha/state/${encodeURIComponent(id)}`);
    if (!r.ok) return `${head('♨', ctx.props.label || id)}<div class="big mid">—</div><div class="sub">${esc(r.error || 'Sin datos')}</div>`;
    const e = r.entity;
    return `${head('♨', ctx.props.label || e.name)}
      <div class="big mid">${e.currentTemperature ?? '—'}<small> °C</small></div>
      <div class="sub">${esc(e.state)}${e.temperature != null ? ` · objetivo ${e.temperature} °C` : ''} · ${esc(id)}</div>`;
  }, 30),
  'knj-ai-status': asyncWidget('✦', 'IA KNJ', async (ctx) => {
    const r = await ctx.api(`/api/proxy?url=${encodeURIComponent('https://bots.knjpro.site/health')}`);
    const up = r && r.status != null && r.status < 500;
    return `${head('✦', 'KNJ BOT CLOUD · IA')}
      <div class="big mid ${up ? 'ok-text' : 'bad-text'}">${up ? '● En línea' : '● Sin respuesta'}</div>
      <div class="sub">Salud general de bots.knjpro.site${r?.ms != null ? ` · ${r.ms} ms` : ''}<br>El semáforo interno de IA de KNJ no es público: se ve en el panel de KNJ BOT CLOUD.</div>`;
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
      <div class="big mid ${up ? 'ok-text' : 'bad-text'}">${up ? '● En línea' : '● Sin respuesta'}</div>
      <div class="sub">bots.knjpro.site${r?.ms != null ? ` · ${r.ms} ms` : ''}${detail ? `<br>${esc(detail)}` : ''}</div>`;
  }, 120),
  'knj-links': {
    mount(el) {
      const links = [
        ['Tu web KNJ', 'https://tuweb.knjpro.site'],
        ['Bots KNJ', 'https://bots.knjpro.site'],
        ['WhatsApp KNJ', 'https://wa.me/message/W7FN2N5R5DRJI1'],
      ];
      el.innerHTML = `${head('↗', 'Accesos KNJ')}<div class="link-list">${links.map(([label, url]) =>
        `<button data-url="${url}">${label} ↗</button>`).join('')}</div>`;
      el.querySelectorAll('[data-url]').forEach((b) => b.onclick = () => window.open(b.dataset.url, '_blank'));
    },
  },
};
