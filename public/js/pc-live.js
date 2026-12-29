// Estado de la PC en vivo (v0.25.0): cliente SSE + pantalla completa.
//
// El agente muestrea 1 vez por segundo (compartido entre clientes) y
// empuja cada muestra por GET /api/pc/live/stream. Acá: conexión con
// reconexión automática (backoff), pausa manual y pausa automática
// cuando el panel queda oculto (no se gasta red ni batería mirando
// otra cosa), gráficas de las últimas 60 muestras y semáforos.
import { t, locale } from './i18n.js?v=0.27.1';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmtBytes(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return '—';
  if (v < 1024) return `${Math.round(v)} B`;
  const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let x = v / 1024; let i = 0;
  while (x >= 1024 && i < units.length - 1) { x /= 1024; i += 1; }
  return `${x.toLocaleString(locale(), { maximumFractionDigits: x >= 100 ? 0 : 1 })} ${units[i]}`;
}
export const fmtRate = (n) => n == null ? '—' : `${fmtBytes(n)}/s`;
export const fmtPct = (n) => n == null || !Number.isFinite(Number(n))
  ? '—' : `${Number(n).toLocaleString(locale(), { maximumFractionDigits: 1 })}%`;
export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}
// Semáforo: ok / warn / bad según umbrales (invert para batería).
export function semaphore(value, { warn = 75, bad = 90, invert = false } = {}) {
  if (value == null || !Number.isFinite(Number(value))) return 'na';
  const v = Number(value);
  if (invert) return v <= 100 - bad ? 'bad' : v <= 100 - warn ? 'warn' : 'ok';
  return v >= bad ? 'bad' : v >= warn ? 'warn' : 'ok';
}
export function sparklinePoints(values, width = 120, height = 36, max = null) {
  const nums = (values || []).filter((v) => v != null && Number.isFinite(Number(v)))
    .map(Number);
  if (nums.length < 2) return '';
  const top = max ?? Math.max(...nums, 1);
  return nums.map((v, i) => {
    const x = (i / (nums.length - 1)) * width;
    const y = height - 2 - (Math.min(v, top) / top) * (height - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}
const sparkSvg = (values, { max = null, label = '' } = {}) => {
  const points = sparklinePoints(values, 120, 36, max);
  if (!points) return `<div class="pcl-spark-empty">${esc(t('Juntando muestras…'))}</div>`;
  return `<svg class="pcl-spark" viewBox="0 0 120 36" preserveAspectRatio="none"
    role="img" aria-label="${esc(label)}"><polyline points="${points}"
    fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
};

// Cliente SSE con fetch (EventSource no manda Authorization).
// Estados: connecting | live | paused | offline | denied.
export function createPcLiveClient({ getToken, onSample, onState,
  fetchImpl = (...args) => fetch(...args) } = {}) {
  let state = 'offline';
  let controller = null;
  let stopped = false;
  let manualPause = false;
  let failures = 0;
  let reconnectTimer = null;

  const setState = (next, detail = null) => {
    state = next;
    try { onState?.(next, detail); } catch { /* UI aislada */ }
  };
  const token = async () => {
    try { return typeof getToken === 'function' ? await getToken() : getToken; }
    catch { return null; }
  };

  async function run() {
    while (!stopped && !manualPause) {
      setState('connecting');
      controller = new AbortController();
      try {
        const auth = await token();
        const res = await fetchImpl('/api/pc/live/stream', {
          headers: auth ? { Authorization: `Bearer ${auth}` } : {},
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
          let message = t('Sin permiso para ver el estado de la PC.');
          try {
            const data = await res.json();
            if (data?.error) message = data.error;
          } catch { /* cuerpo no JSON */ }
          setState('denied', message);
          // Reintento espaciado: si el dueño otorga el permiso, el
          // widget se recupera solo sin recargar el panel.
          await new Promise((resolve) => {
            reconnectTimer = setTimeout(resolve, 15000);
          });
          continue;
        }
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        failures = 0;
        setState('live');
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
            const event = chunk.split('\n').find((l) => l.startsWith('event:'))
              ?.slice(6).trim() || 'sample';
            const dataLine = chunk.split('\n').find((l) => l.startsWith('data:'));
            if (!dataLine) continue;
            let data = null;
            try { data = JSON.parse(dataLine.slice(5).trim()); } catch { continue; }
            if (event === 'sample') {
              try { onSample?.(data); } catch { /* UI aislada */ }
            } else if (event === 'error') {
              setState('denied', data?.error || t('El stream se cortó.'));
              throw Object.assign(new Error('denied'), { denied: true });
            }
          }
        }
        if (!stopped && !manualPause) throw new Error(t('El agente cerró el stream'));
      } catch (e) {
        if (stopped || manualPause || e?.name === 'AbortError') break;
        failures += 1;
        if (!e?.denied) setState('offline', e?.message || String(e));
        const backoff = e?.denied ? 15000
          : Math.min(15000, 1000 * 2 ** Math.min(failures - 1, 4));
        await new Promise((resolve) => {
          reconnectTimer = setTimeout(resolve, backoff + Math.random() * 400);
        });
      }
    }
    if (manualPause && !stopped) setState('paused');
    else if (stopped) setState('offline');
  }

  return {
    get state() { return state; },
    start() {
      if (stopped) return;
      manualPause = false;
      run();
    },
    pause() {
      manualPause = true;
      controller?.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      setState('paused');
    },
    resume() {
      if (stopped || !manualPause) return;
      manualPause = false;
      run();
    },
    stop() {
      stopped = true;
      controller?.abort();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    },
  };
}

// Historial de 60 muestras por métrica para las gráficas.
export function createLiveHistory(limit = 60) {
  const series = { cpu: [], ram: [], rx: [], tx: [], diskRead: [],
    diskWrite: [], gpu: [], temp: [] };
  return {
    series,
    push(sample) {
      const add = (key, value) => {
        series[key].push(value ?? null);
        if (series[key].length > limit) series[key].shift();
      };
      add('cpu', sample?.cpu?.percent);
      add('ram', sample?.ram?.usedPercent);
      add('rx', sample?.network?.rxRate);
      add('tx', sample?.network?.txRate);
      add('diskRead', sample?.diskIo?.readRate);
      add('diskWrite', sample?.diskIo?.writeRate);
      add('gpu', sample?.gpu?.percent);
      add('temp', sample?.temperature?.celsius);
    },
  };
}

const dot = (level) => `<span class="pcl-dot pcl-dot-${level}" aria-hidden="true"></span>`;

function card(title, level, big, sub, spark = '') {
  return `<section class="pcl-card pcl-${level}">
    <h4>${dot(level)}${esc(title)}</h4>
    <div class="pcl-big">${big}</div>
    <div class="pcl-sub">${sub}</div>${spark}</section>`;
}

export function liveCardsHtml(sample, history) {
  if (!sample) return `<p class="pcx-muted pcx-empty">${esc(t('Esperando la primera muestra…'))}</p>`;
  const s = sample;
  const cores = (s.cpu?.cores || []).map((p, i) =>
    `<div class="pcl-core"><span>${i + 1}</span><div class="pcl-bar pcl-${semaphore(p)}">
      <i style="width:${Math.min(100, p ?? 0)}%"></i></div><b>${esc(fmtPct(p))}</b></div>`).join('');
  const ifaces = (s.network?.interfaces || []).map((i) =>
    `<div class="pcl-row"><span>${esc(i.name)}${i.addresses?.length
      ? ` <small>${esc(i.addresses.join(', '))}</small>` : ''}</span>
      <b>↓ ${esc(fmtRate(i.rxRate))} · ↑ ${esc(fmtRate(i.txRate))}</b></div>`).join('');
  const disks = (s.disks || []).map((d) =>
    `<div class="pcl-row"><span>${esc(d.path)}</span>
      <b>${esc(fmtPct(d.usedPercent))} · ${esc(fmtBytes(d.free))} ${esc(t('libres'))}</b></div>`).join('');
  const procRows = (items, metric) => (items || []).map((p) =>
    `<div class="pcl-row"><span>${esc(p.name)} <small>PID ${esc(p.pid)}</small></span>
      <b>${metric === 'cpu' ? esc(fmtPct(p.cpuPercent)) : esc(fmtBytes(p.memBytes))}</b></div>`).join('')
    || `<div class="pcl-sub">${esc(t('Sin datos'))}</div>`;
  const fans = (s.fans || []).map((f) =>
    `<div class="pcl-row"><span>${esc(f.label)}</span><b>${esc(f.rpm)} rpm</b></div>`).join('');
  const audioApps = (s.audio?.apps || []).map((a) =>
    `<div class="pcl-row"><span>${esc(a.name)}</span><b>${a.muted
      ? esc(t('silenciada')) : esc(fmtPct(a.volume))}</b></div>`).join('');

  return `<div class="pcl-grid">
    ${card('CPU', semaphore(s.cpu?.percent), esc(fmtPct(s.cpu?.percent)),
      `${esc(s.cpu?.model || '')} · ${esc(s.cpu?.coreCount ?? '—')} ${esc(t('núcleos'))}`,
      `${sparkSvg(history.series.cpu, { max: 100, label: 'CPU' })}
       <div class="pcl-cores">${cores}</div>`)}
    ${card('RAM', semaphore(s.ram?.usedPercent), esc(fmtPct(s.ram?.usedPercent)),
      `${esc(fmtBytes(s.ram?.used))} / ${esc(fmtBytes(s.ram?.total))}${
        s.swap ? `<br>Swap ${esc(fmtPct(s.swap.usedPercent))} · ${esc(fmtBytes(s.swap.used))} / ${esc(fmtBytes(s.swap.total))}` : ''}`,
      sparkSvg(history.series.ram, { max: 100, label: 'RAM' }))}
    ${card(t('Red'), 'na',
      `↓ ${esc(fmtRate(s.network?.rxRate))}`,
      `↑ ${esc(fmtRate(s.network?.txRate))}`,
      `${sparkSvg(history.series.rx, { label: t('Descarga') })}${ifaces}`)}
    ${card(t('Disco'), semaphore(s.disk?.usedPercent), esc(fmtPct(s.disk?.usedPercent)),
      `${esc(s.disk?.path || '')} · ${esc(fmtBytes(s.disk?.free))} ${esc(t('libres'))}<br>
       ${esc(t('Lectura'))} ${esc(fmtRate(s.diskIo?.readRate))} · ${esc(t('Escritura'))} ${esc(fmtRate(s.diskIo?.writeRate))}`,
      `${sparkSvg(history.series.diskRead, { label: t('Lectura de disco') })}${disks}`)}
    ${card('GPU', semaphore(s.gpu?.percent),
      s.gpu ? esc(fmtPct(s.gpu.percent)) : '—',
      s.gpu ? `${esc(s.gpu.name)} · ${esc(s.gpu.memUsedMB ?? '—')}/${esc(s.gpu.memTotalMB ?? '—')} MB${
        s.gpu.temperatureC != null ? ` · ${esc(s.gpu.temperatureC)}°C` : ''}${
        s.gpu.fanPercent != null ? ` · ${esc(t('ventilador'))} ${esc(fmtPct(s.gpu.fanPercent))}` : ''}`
        : esc(t('Sin GPU legible en esta PC')),
      s.gpu ? sparkSvg(history.series.gpu, { max: 100, label: 'GPU' }) : '')}
    ${card(t('Temperatura y ventiladores'),
      semaphore(s.temperature?.celsius, { warn: 75, bad: 90 }),
      s.temperature ? `${esc(s.temperature.celsius)}°C` : '—',
      s.temperature ? esc(s.temperature.source || '') : esc(t('El SO no expone temperatura acá')),
      `${sparkSvg(history.series.temp, { label: t('Temperatura') })}${fans}`)}
    ${card(t('Batería y encendido'),
      semaphore(s.battery?.percent, { warn: 35, bad: 15, invert: true }),
      s.battery ? esc(fmtPct(s.battery.percent)) : '—',
      `${s.battery ? (s.battery.charging ? esc(t('Cargando')) : esc(t('Descargando')))
        : esc(t('Sin batería (PC de escritorio)'))}<br>
       ${esc(t('Encendida hace'))} ${esc(fmtDuration(s.uptimeSec))} · load ${esc((s.load || []).join(' / '))}`)}
    ${card(t('Ventana activa'), 'na',
      `<span class="pcl-big-text">${esc(s.activeWindow?.app || s.activeWindow?.title || '—')}</span>`,
      esc(s.activeWindow?.error || s.activeWindow?.title || ''))}
    ${card(t('Audio'), 'na',
      s.audio && !s.audio.error ? esc(fmtPct(s.audio.volume)) : '—',
      s.audio?.error ? esc(s.audio.error)
        : `${s.audio?.muted ? esc(t('Salida silenciada')) : esc(t('Salida activa'))} · ${
          s.audio?.micMuted == null ? esc(t('micrófono —'))
            : s.audio.micMuted ? esc(t('micrófono silenciado')) : esc(t('micrófono activo'))}`,
      audioApps)}
    ${card('OBS', s.obs?.connected ? 'ok' : 'na',
      `<span class="pcl-big-text">${s.obs?.connected
        ? esc(s.obs.currentScene || t('Conectado'))
        : s.obs?.configured ? esc(t('Sin conectar')) : esc(t('Sin configurar'))}</span>`,
      s.obs?.connected
        ? `${s.obs.recording ? `● ${esc(t('Grabando'))} ${esc(s.obs.recordTimecode || '')}` : esc(t('Sin grabar'))} · ${
            s.obs.streaming ? `● ${esc(t('En vivo'))} ${esc(s.obs.streamTimecode || '')}` : esc(t('Sin stream'))}`
        : esc(s.obs?.error || ''))}
    ${card(`${t('Procesos')} · CPU`, 'na',
      `<span class="pcl-big-text">${esc(s.processes?.count ?? '—')} ${esc(t('procesos'))}</span>`,
      '', procRows(s.processes?.topCpu, 'cpu'))}
    ${card(`${t('Procesos')} · RAM`, 'na',
      `<span class="pcl-big-text">${esc(t('Top memoria'))}</span>`,
      '', procRows(s.processes?.topMem, 'mem'))}
  </div>`;
}


// ------------------------------------------------- rendimiento (v0.27.0)
// Tarjetas estilo captura de Jorge: PROCESSOR / GRAPHICS / MEMORY /
// NETWORK, oscuras redondeadas, color por tarjeta, gráfica histórica
// con relleno suave. Datos reales del stream 1 s; lo que el SO no
// expone se muestra «—», nunca inventado.
export function fmtGB(bytes) {
  if (bytes == null) return '—';
  const v = Number(bytes);
  if (!Number.isFinite(v) || v < 0) return '—';
  const gb = v / 1e9;
  return `${gb.toLocaleString(locale(),
    { maximumFractionDigits: gb >= 100 ? 0 : 1 })} GB`;
}
export const fmtGBPair = (used, total) =>
  `${fmtGB(used)} / ${fmtGB(total)}`;
export function areaPath(values, width = 300, height = 90, max = null) {
  const nums = (values || []).map((v) =>
    (v == null || !Number.isFinite(Number(v)) ? null : Number(v)));
  const valid = nums.filter((v) => v != null);
  if (valid.length < 2) return { line: '', area: '' };
  const top = max ?? Math.max(...valid, 1);
  const step = width / Math.max(nums.length - 1, 1);
  let line = '';
  let started = false;
  nums.forEach((v, i) => {
    if (v == null) { started = false; return; }
    const x = (i * step).toFixed(1);
    const y = (height - 3 - (Math.min(v, top) / top) * (height - 8)).toFixed(1);
    line += `${started ? ' L' : 'M'}${x},${y}`;
    started = true;
  });
  const area = line ? `${line} L${width},${height} L0,${height} Z` : '';
  return { line, area };
}
const perfChart = (series, color, { max = null, label = '' } = {}) => {
  const { line, area } = areaPath(series, 300, 90, max);
  if (!line) return `<div class="perf-chart-empty">${esc(t('Juntando muestras…'))}</div>`;
  return `<svg class="perf-chart" viewBox="0 0 300 90" preserveAspectRatio="none"
    role="img" aria-label="${esc(label)}">
    <path d="${area}" fill="${color}" opacity="0.16"/>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="2"
      stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
};
const perfBar = (percent, color) => `<div class="perf-bar" role="img"
  aria-label="${esc(fmtPct(percent))}"><i style="width:${percent == null
    ? 0 : Math.min(100, Math.max(0, percent))}%;background:${color}"></i></div>`;
const bigPct = (v) => v == null || !Number.isFinite(Number(v))
  ? '<span class="perf-big">—</span>'
  : `<span class="perf-big">${Math.round(v)}</span><span class="perf-unit">%</span>`;

export const PERF_KINDS = ['processor', 'graphics', 'memory', 'network'];
export function perfCardHtml(kind, sample, history) {
  const s = sample;
  const series = history?.series || {};
  if (!s) {
    return `<section class="perf-card perf-${kind}">
      <div class="perf-head"><span class="perf-title">${esc(kind.toUpperCase())}</span></div>
      <div class="perf-wait">${esc(t('Esperando la primera muestra…'))}</div></section>`;
  }
  if (kind === 'processor') {
    const temp = s.temperature?.celsius;
    return `<section class="perf-card perf-processor">
      <div class="perf-head"><span class="perf-title">PROCESSOR</span>
        <span class="perf-model">${esc(s.cpu?.model || '—')}</span></div>
      <div class="perf-main">${bigPct(s.cpu?.percent)}
        <span class="perf-pill">${temp == null ? '—°C' : `${esc(Math.round(temp))}°C`}</span></div>
      ${perfChart(series.cpu, '#2dd4bf', { max: 100, label: 'CPU' })}</section>`;
  }
  if (kind === 'graphics') {
    const g = s.gpu;
    const pill = g
      ? `${g.temperatureC == null ? '—°C' : `${Math.round(g.temperatureC)}°C`} · ${g.powerW == null ? '— W' : `${Math.round(g.powerW)} W`}`
      : '—°C · — W';
    return `<section class="perf-card perf-graphics">
      <div class="perf-head"><span class="perf-title">GRAPHICS</span>
        <span class="perf-model">${esc(g?.name || t('Sin GPU legible en esta PC'))}</span></div>
      <div class="perf-main">${bigPct(g?.percent)}
        <span class="perf-pill">${esc(pill)}</span></div>
      ${perfChart(series.gpu, '#a3e635', { max: 100, label: 'GPU' })}</section>`;
  }
  if (kind === 'memory') {
    const vramUsed = s.gpu?.memUsedMB == null ? null : s.gpu.memUsedMB * 1048576;
    const vramTotal = s.gpu?.memTotalMB == null ? null : s.gpu.memTotalMB * 1048576;
    const vramPct = vramUsed != null && vramTotal
      ? (vramUsed / vramTotal) * 100 : null;
    const disks = (s.disks || []).slice(0, 4).map((d) => {
      const label = /^[a-zA-Z]:/.test(d.path || '')
        ? `${d.path[0].toUpperCase()}:` : (d.path || '—');
      return `<div class="perf-disk"><div class="perf-disk-head">
        <span>${esc(label)}</span><b>${esc(fmtPct(d.usedPercent))}</b></div>
        ${perfBar(d.usedPercent, '#cbd5e1')}</div>`;
    }).join('');
    return `<section class="perf-card perf-memory">
      <div class="perf-head"><span class="perf-title">MEMORY</span>
        <span class="perf-model">${esc(t('Encendida hace'))} ${esc(fmtDuration(s.uptimeSec))}</span></div>
      <div class="perf-mem-row"><span>RAM</span>
        <b>${esc(fmtGBPair(s.ram?.used, s.ram?.total))}</b></div>
      ${perfBar(s.ram?.usedPercent, '#a78bfa')}
      <div class="perf-mem-row"><span>VRAM</span>
        <b>${esc(fmtGBPair(vramUsed, vramTotal))}</b></div>
      ${perfBar(vramPct, '#a3e635')}
      <div class="perf-disks">${disks || `<span class="perf-wait">—</span>`}</div>
      </section>`;
  }
  // network
  const ping = s.network?.ping;
  const pingText = ping
    ? `Ping ${ping.ms == null ? '—' : `${ping.ms} ms`} · ${t('pérdida')} ${ping.lossPercent == null ? '—' : `${ping.lossPercent}%`}`
    : `Ping — · ${t('pérdida')} —`;
  const rx = areaPath(series.rx, 300, 90);
  const tx = areaPath(series.tx, 300, 90);
  const chart = rx.line || tx.line
    ? `<svg class="perf-chart" viewBox="0 0 300 90" preserveAspectRatio="none"
        role="img" aria-label="${esc(t('Red'))}">
        ${rx.area ? `<path d="${rx.area}" fill="#f59e0b" opacity="0.16"/>` : ''}
        ${rx.line ? `<path d="${rx.line}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : ''}
        ${tx.line ? `<path d="${tx.line}" fill="none" stroke="#60a5fa" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : ''}
      </svg>`
    : `<div class="perf-chart-empty">${esc(t('Juntando muestras…'))}</div>`;
  return `<section class="perf-card perf-network">
    <div class="perf-head"><span class="perf-title">NETWORK</span>
      <span class="perf-model" title="${esc(ping?.host || '')}">${esc(pingText)}</span></div>
    <div class="perf-net-rates">
      <span class="perf-rx">↓ ${esc(fmtRate(s.network?.rxRate))}</span>
      <span class="perf-tx">↑ ${esc(fmtRate(s.network?.txRate))}</span></div>
    ${chart}</section>`;
}

let activeLiveScreen = null;

export function openPcLive({ getToken } = {}) {
  if (activeLiveScreen) activeLiveScreen.close();
  const prevFocus = document.activeElement;
  const history = createLiveHistory(60);
  let lastSample = null;
  let closed = false;
  let autoPaused = false;

  const overlay = document.createElement('div');
  overlay.className = 'pcx-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', t('Estado de la PC en vivo'));
  overlay.innerHTML = `
    <div class="pcx-shell">
      <header class="pcx-head">
        <div class="pcx-title">🖥️ ${esc(t('Estado de la PC en vivo'))}
          <span class="pcx-readonly">1 ${esc(t('muestra/s'))}</span></div>
        <button type="button" class="pcx-btn" data-act="pause">${esc(t('Pausar'))}</button>
        <button type="button" class="pcx-close" data-act="close"
          aria-label="${esc(t('Cerrar'))}">×</button>
      </header>
      <div class="pcx-status" data-region="status"></div>
      <section class="pcl-body" data-region="body">
        <p class="pcx-muted pcx-empty">${esc(t('Conectando con el agente…'))}</p>
      </section>
    </div>`;
  document.body.appendChild(overlay);
  const statusEl = overlay.querySelector('[data-region="status"]');
  const bodyEl = overlay.querySelector('[data-region="body"]');
  const pauseBtn = overlay.querySelector('[data-act="pause"]');

  const stateText = {
    connecting: t('Conectando…'),
    live: t('En vivo'),
    paused: t('Pausado'),
    offline: t('Desconectado, reconectando…'),
    denied: t('Sin acceso'),
  };
  function renderStatus(state, detail) {
    const when = lastSample?.at
      ? new Date(lastSample.at).toLocaleTimeString(locale()) : '—';
    statusEl.innerHTML = `<div class="pcx-chips">
      <span class="pcx-chip ${state === 'live' ? 'pcx-chip-ok' : 'pcx-chip-warn'}">
        ${dot(state === 'live' ? 'ok' : state === 'denied' ? 'bad' : 'warn')}
        ${esc(stateText[state] || state)}</span>
      <span class="pcx-chip">${esc(t('Última muestra'))}: ${esc(when)}${
        lastSample?.seq ? ` · #${esc(lastSample.seq)}` : ''}</span>
      ${lastSample?.hostname ? `<span class="pcx-chip">${esc(lastSample.hostname)}</span>` : ''}
    </div>${detail && state !== 'live'
      ? `<div class="pcx-banner ${state === 'denied' ? 'pcx-banner-bad' : ''}">${esc(detail)}</div>` : ''}`;
    pauseBtn.textContent = state === 'paused' ? t('Seguir') : t('Pausar');
  }

  const client = createPcLiveClient({
    getToken,
    onSample(sample) {
      lastSample = sample;
      history.push(sample);
      if (!closed) {
        bodyEl.innerHTML = liveCardsHtml(sample, history);
        renderStatus('live');
      }
    },
    onState(state, detail) { if (!closed) renderStatus(state, detail); },
  });

  function onVisibility() {
    if (document.hidden && client.state === 'live') {
      autoPaused = true;
      client.pause();
    } else if (!document.hidden && autoPaused) {
      autoPaused = false;
      client.resume();
    }
  }
  document.addEventListener('visibilitychange', onVisibility);
  function onKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  }
  document.addEventListener('keydown', onKeydown, true);
  overlay.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') close();
    else if (act === 'pause') {
      autoPaused = false;
      if (client.state === 'paused') client.resume();
      else client.pause();
    }
  });
  function close() {
    if (closed) return;
    closed = true;
    client.stop();
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('keydown', onKeydown, true);
    overlay.remove();
    if (activeLiveScreen?.element === overlay) activeLiveScreen = null;
    prevFocus?.focus?.();
  }
  renderStatus('connecting');
  client.start();
  overlay.querySelector('[data-act="close"]').focus();
  activeLiveScreen = { close, element: overlay, client };
  return activeLiveScreen;
}

// Hub compartido para widgets: un solo stream SSE en el panel aunque
// haya varios widgets en vivo; se pausa oculto y se corta sin oyentes.
let sharedHub = null;
export function subscribePcLive(getToken, onSample, onState) {
  if (!sharedHub) {
    const listeners = new Set();
    const history = createLiveHistory(60);
    let lastSample = null;
    let autoPaused = false;
    const client = createPcLiveClient({
      getToken,
      onSample(sample) {
        lastSample = sample;
        history.push(sample);
        for (const l of [...listeners]) l.onSample?.(sample, history);
      },
      onState(state, detail) {
        for (const l of [...listeners]) l.onState?.(state, detail, lastSample, history);
      },
    });
    const onVisibility = () => {
      if (document.hidden && client.state === 'live') {
        autoPaused = true; client.pause();
      } else if (!document.hidden && autoPaused && listeners.size) {
        autoPaused = false; client.resume();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    sharedHub = { listeners, history, client,
      get lastSample() { return lastSample; },
      destroy() {
        document.removeEventListener('visibilitychange', onVisibility);
        client.stop();
        sharedHub = null;
      } };
    client.start();
  }
  const listener = { onSample, onState };
  sharedHub.listeners.add(listener);
  if (sharedHub.lastSample) {
    queueMicrotask(() => onSample?.(sharedHub.lastSample, sharedHub.history));
  }
  onState?.(sharedHub.client.state, null, sharedHub.lastSample, sharedHub.history);
  return () => {
    sharedHub?.listeners.delete(listener);
    if (sharedHub && !sharedHub.listeners.size) sharedHub.destroy();
  };
}
