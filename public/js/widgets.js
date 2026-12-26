// Render de widgets del panel. Para agregar uno nuevo: definilo en
// src/widgets.js (registro) y sumá acá su mount() con el mismo id.
// mount(el, ctx) puede devolver una función update(ctx) que el panel llama
// en cada refresco de stats (cada 2 s).
// ctx = { id, props, stats, webhooks, api, toast, mode }.
// mode 'public' (Coolify): los widgets de sistema son de ESTE dispositivo
// (APIs del navegador); los del agente se etiquetan «Servidor» y son
// opcionales. mode 'local' (agente en la PC): el agente es esta PC.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gb = (n) => n == null ? '—' : (n / 1e9).toFixed(1) + ' GB';
const rate = (n) => n == null ? '—' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB/s' : Math.round(n / 1e3) + ' KB/s';
const dur = (s) => s == null ? '—' : s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.floor(s % 86400 / 3600)} h`
  : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : `${Math.floor(s / 60)} min`;

const head = (icon, title) =>
  `<div class="w-head"><span class="w-icon" aria-hidden="true">${icon}</span><h3>${esc(title)}</h3></div>`;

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
    const render = async () => { const d = await deviceSnapshot(); if (alive) draw(el, d); };
    render();
    const t = setInterval(render, 10000);
    const on = () => render();
    addEventListener('online', on); addEventListener('offline', on);
    addEventListener('resize', on); addEventListener('orientationchange', on);
    return Object.assign(render, { stop: () => {
      alive = false; clearInterval(t);
      removeEventListener('online', on); removeEventListener('offline', on);
      removeEventListener('resize', on); removeEventListener('orientationchange', on);
    } });
  },
});
const noData = (el, icon, title, what) => {
  el.innerHTML = `${head(icon, title)}<div class="big mid">—</div>
    <div class="sub">${what} no disponible en este navegador</div>`;
};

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
      const t = setInterval(tick, 1000);
      return Object.assign(tick, { stop: () => clearInterval(t) });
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
      let left = 25 * 60, timer = null, mode = 'Enfoque';
      const draw = () => {
        el.innerHTML = `${head('◐', 'Pomodoro')}
          <div class="big mid">${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}</div>
          <div class="btn-row"><button data-t>${timer ? 'Pausar' : 'Iniciar'}</button><button data-r>Reiniciar</button></div>`;
        el.querySelector('[data-t]').onclick = () => {
          if (timer) { clearInterval(timer); timer = null; }
          else timer = setInterval(() => {
            if (--left <= 0) {
              clearInterval(timer); timer = null;
              mode = mode === 'Enfoque' ? 'Descanso' : 'Enfoque';
              left = (mode === 'Enfoque' ? 25 : 5) * 60;
              navigator.vibrate?.([200, 100, 200]);
            }
            draw();
          }, 1000);
          draw();
        };
        el.querySelector('[data-r]').onclick = () => { clearInterval(timer); timer = null; mode = 'Enfoque'; left = 25 * 60; draw(); };
      };
      draw();
      return Object.assign(() => {}, { stop: () => clearInterval(timer) });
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
};
