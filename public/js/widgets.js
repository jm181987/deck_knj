// Render de widgets del panel. Para agregar uno nuevo: definilo en
// src/widgets.js (registro) y sumá acá su mount() con el mismo id.
// mount(el, ctx) puede devolver una función update(ctx) que el panel llama
// en cada refresco de stats (cada 2 s). ctx = { id, props, stats, webhooks, api, toast }.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gb = (n) => n == null ? '—' : (n / 1e9).toFixed(1) + ' GB';
const rate = (n) => n == null ? '—' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB/s' : Math.round(n / 1e3) + ' KB/s';
const dur = (s) => s == null ? '—' : s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.floor(s % 86400 / 3600)} h`
  : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : `${Math.floor(s / 60)} min`;

const head = (icon, title) =>
  `<div class="w-head"><span class="w-icon" aria-hidden="true">${icon}</span><h3>${esc(title)}</h3></div>`;

function meter(el, icon, title, percent, sub) {
  el.innerHTML = `${head(icon, title)}
    <div class="big">${percent ?? '—'}${percent == null ? '' : '<small>%</small>'}</div>
    <div class="sub">${esc(sub)}</div>
    <div class="bar ${percent >= 85 ? 'hot' : ''}"><i style="width:${Math.min(100, percent ?? 0)}%"></i></div>`;
}
const statWidget = (pick) => ({
  mount(el, ctx) { const u = (c) => pick(el, c.stats); u(ctx); return u; },
});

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
  cpu: statWidget((el, s) => meter(el, '▦', 'CPU', s?.cpu.percent, `${s?.cpu.cores ?? '—'} núcleos`)),
  ram: statWidget((el, s) => meter(el, '▤', 'RAM', s?.ram.usedPercent,
    `${gb(s ? s.ram.total - s.ram.free : null)} de ${gb(s?.ram.total)}`)),
  disk: statWidget((el, s) => meter(el, '◉', `Disco ${s?.disk?.path ?? ''}`, s?.disk?.usedPercent,
    `Libre ${gb(s?.disk?.free)} de ${gb(s?.disk?.total)}`)),
  network: statWidget((el, s) => {
    const ip = s?.network.addresses?.[0]?.address || '—';
    el.innerHTML = `${head('⇅', 'Red')}<div class="big mid">${esc(ip)}</div>
      <div class="sub">↓ ${rate(s?.network.rxRate)}<br>↑ ${rate(s?.network.txRate)}</div>`;
  }),
  system: statWidget((el, s) => {
    el.innerHTML = `${head('⬢', 'Sistema')}<div class="big mid">${esc(s?.system.hostname || '—')}</div>
      <div class="sub">${esc(s?.system.platform || '')} ${esc(s?.system.release || '')}<br>Encendido ${dur(s?.system.uptimeSec)}</div>`;
  }),
  processes: statWidget((el, s) => {
    const rows = (s?.processes || []).slice(0, 6).map((p) =>
      `<tr><td>${esc(p.name)}</td><td>${p.cpu != null ? p.cpu.toFixed(1) + '%' : gb(p.mem)}</td></tr>`).join('');
    el.innerHTML = `${head('☰', 'Procesos')}<table>${rows || '<tr><td>Sin datos</td><td></td></tr>'}</table>`;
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
