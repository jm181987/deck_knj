// Estado de la PC en tiempo real (v0.25.0).
//
// Jorge: «¿incluye ver status en tiempo real de la PC?». Ahora sí:
// un muestreador compartido en el agente toma UNA muestra por segundo
// para todos los clientes SSE (no un polling por teléfono), y se
// apaga solo cuando no queda ningún suscriptor. Las secciones caras
// (procesos en Windows/macOS, ventana activa, audio, OBS, GPU,
// batería) se cachean 2-10 s dentro del colector: la muestra sale
// cada 1 s igual, y cada sección declara su hora cuando viene de
// caché. Todo best-effort honesto: lo que el SO no expone va null.
import os from 'node:os';
import { existsSync, readFileSync, readdirSync, statfsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { defaultExec } from './control.js';
import { parseNvidiaSmi, parsePmsetBattery, parseWindowsBattery,
  parseWindowsTemperature } from './stats.js';
import { pingHost as defaultPingHost } from './ping.js';

export const PC_LIVE_INTERVAL_MS = 1000;

// ------------------------------------------------------------------
// Muestreador compartido: N suscriptores, 1 colecta por intervalo.
// ------------------------------------------------------------------
export class LiveSampler {
  constructor({ intervalMs = PC_LIVE_INTERVAL_MS, collect,
    schedule = (fn, ms) => setTimeout(fn, ms),
    cancel = (timer) => clearTimeout(timer),
    now = () => Date.now() } = {}) {
    if (typeof collect !== 'function') throw new Error('LiveSampler necesita collect()');
    this.intervalMs = Math.max(10, Number(intervalMs) || PC_LIVE_INTERVAL_MS);
    this.collect = collect;
    this.schedule = schedule;
    this.cancel = cancel;
    this.now = now;
    this.subscribers = new Set();
    this.timer = null;
    this.collecting = null;
    this.samples = 0;
    this.lastSample = null;
    this.lastSampleAt = null;
    this.lastError = null;
    this.startedAt = null;
  }

  get running() { return this.subscribers.size > 0; }

  status() {
    return {
      running: this.running,
      subscribers: this.subscribers.size,
      intervalMs: this.intervalMs,
      samples: this.samples,
      collecting: Boolean(this.collecting),
      lastSampleAt: this.lastSampleAt,
      lastError: this.lastError,
    };
  }

  // fn(sample) por muestra; fn(null, error) si la colecta falla.
  // Devuelve la función para desuscribirse. El primer suscriptor
  // arranca el muestreo; el último en irse lo apaga.
  subscribe(fn) {
    this.subscribers.add(fn);
    if (this.subscribers.size === 1) {
      this.startedAt = this.now();
      this.tick();
    } else if (this.lastSample
      && this.now() - Date.parse(this.lastSampleAt) < this.intervalMs) {
      // Muestra fresca compartida: el nuevo cliente no espera 1 s.
      const sample = this.lastSample;
      queueMicrotask(() => { if (this.subscribers.has(fn)) this.deliver(fn, sample); });
    }
    return () => this.unsubscribe(fn);
  }

  unsubscribe(fn) {
    this.subscribers.delete(fn);
    if (!this.subscribers.size && this.timer) {
      this.cancel(this.timer);
      this.timer = null;
    }
  }

  deliver(fn, sample, error = null) {
    try { fn(sample, error); } catch { this.unsubscribe(fn); }
  }

  async tick() {
    if (!this.running || this.collecting) return;
    const started = this.now();
    this.collecting = (async () => {
      try {
        const sample = await this.collect();
        this.samples += 1;
        this.lastSample = sample;
        this.lastSampleAt = sample?.at || new Date(this.now()).toISOString();
        this.lastError = null;
        for (const fn of [...this.subscribers]) this.deliver(fn, sample);
      } catch (e) {
        this.lastError = e?.message || String(e);
        for (const fn of [...this.subscribers]) this.deliver(fn, null, e);
      } finally {
        this.collecting = null;
      }
    })();
    await this.collecting;
    if (!this.running) return;
    // Ritmo desde el inicio de la muestra: si colectar tardó 200 ms,
    // la próxima sale en 800 ms. Si tardó más que el intervalo, sale
    // enseguida pero nunca se solapan dos colectas.
    const delay = Math.max(0, this.intervalMs - (this.now() - started));
    this.timer = this.schedule(() => { this.timer = null; this.tick(); }, delay);
    this.timer?.unref?.();
  }
}

// ------------------------------------------------------------------
// Parsers puros (testeables sin hardware)
// ------------------------------------------------------------------
export function parseProcNetDev(text) {
  const out = [];
  for (const line of String(text || '').split('\n').slice(2)) {
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const name = line.slice(0, idx).trim();
    const cols = line.slice(idx + 1).trim().split(/\s+/).map(Number);
    if (!name || cols.length < 16 || !Number.isFinite(cols[0])) continue;
    out.push({ name, rxBytes: cols[0], txBytes: cols[8] });
  }
  return out;
}

const WHOLE_DISK = /^(sd[a-z]+|vd[a-z]+|xvd[a-z]+|nvme\d+n\d+|mmcblk\d+|hd[a-z]+)$/;
export function parseDiskstats(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 14) continue;
    const name = cols[2];
    if (!WHOLE_DISK.test(name)) continue; // particiones: doble conteo
    const sectorsRead = Number(cols[5]);
    const sectorsWritten = Number(cols[9]);
    if (!Number.isFinite(sectorsRead) || !Number.isFinite(sectorsWritten)) continue;
    out.push({ name, readBytes: sectorsRead * 512, writeBytes: sectorsWritten * 512 });
  }
  return out;
}

export function parseMeminfo(text) {
  const values = {};
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^(\w+):\s+(\d+)\s*kB/);
    if (m) values[m[1]] = Number(m[2]) * 1024;
  }
  const swapTotal = values.SwapTotal ?? null;
  const swapFree = values.SwapFree ?? null;
  return {
    memAvailable: values.MemAvailable ?? null,
    swap: swapTotal == null ? null : {
      total: swapTotal,
      free: swapFree,
      used: swapFree == null ? null : swapTotal - swapFree,
      usedPercent: swapTotal > 0 && swapFree != null
        ? Math.round(100 * (1 - swapFree / swapTotal)) : null,
    },
  };
}

export function parseNetstatInterfaces(text) {
  const byName = new Map();
  for (const line of String(text || '').split('\n').slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 10 || !cols[2]?.startsWith('<Link')) continue;
    const rx = Number(cols[6]); const tx = Number(cols[9]);
    if (!Number.isFinite(rx) || !Number.isFinite(tx)) continue;
    if (!byName.has(cols[0])) byName.set(cols[0], { name: cols[0], rxBytes: rx, txBytes: tx });
  }
  return [...byName.values()];
}

export function parseSwapUsage(text) {
  // macOS: total = 2048.00M  used = 512.25M  free = 1535.75M
  const m = String(text || '').match(
    /total\s*=\s*([\d.]+)([KMG])\s+used\s*=\s*([\d.]+)([KMG])\s+free\s*=\s*([\d.]+)([KMG])/i);
  if (!m) return null;
  const mult = { K: 1024, M: 1024 ** 2, G: 1024 ** 3 };
  const total = Number(m[1]) * mult[m[2].toUpperCase()];
  const used = Number(m[3]) * mult[m[4].toUpperCase()];
  const free = Number(m[5]) * mult[m[6].toUpperCase()];
  return { total, used, free,
    usedPercent: total > 0 ? Math.round(100 * used / total) : null };
}

export function parsePsTop(text, totalMem = 0) {
  const items = [];
  for (const line of String(text || '').split('\n')) {
    const m = line.trim().match(/^(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(.+)$/);
    if (!m) continue;
    const rss = Number(m[4]) * 1024;
    items.push({
      pid: Number(m[1]),
      name: m[5].trim().split('/').pop(),
      cpuPercent: Number(m[2]),
      memPercent: Number(m[3]),
      memBytes: rss,
    });
  }
  return items.filter((p) => p.name !== 'ps');
}

const clampPct = (v) => v == null || !Number.isFinite(Number(v)) ? null
  : Math.max(0, Math.min(100, Math.round(Number(v) * 10) / 10));
const rateOf = (current, previous, elapsedSec) => {
  if (current == null || previous == null || !(elapsedSec > 0) || current < previous) return null;
  return Math.round((current - previous) / elapsedSec);
};

// Pérdida de ping (v0.27.0): % de fallos en las últimas N mediciones.
export function pingLossPercent(results) {
  const list = (results || []).filter((r) => r != null);
  if (!list.length) return null;
  const lost = list.filter((r) => r.ok !== true).length;
  return Math.round((lost / list.length) * 1000) / 10;
}

// ------------------------------------------------------------------
// Colector: una muestra completa. Estado propio para deltas/cachés.
// ------------------------------------------------------------------
export function createPcLiveCollector({
  platform = process.platform,
  execImpl = defaultExec,
  obs = null,               // ObsClient o null
  audioProvider = null,     // async () => audioStatus(...)
  activeWindowProvider = null,
  pingHost = process.env.DECK_PING_HOST || '1.1.1.1',
  pingImpl = null,
  now = () => Date.now(),
} = {}) {
  const state = {
    seq: 0,
    prevCpu: null,       // [{total,idle}]
    prevNet: new Map(),  // name -> {rx,tx,at}
    prevDiskIo: new Map(),
    prevProcCpu: new Map(), // pid -> {cpuSeconds, at}
    cache: new Map(),    // clave -> {at, value, promise}
    pingResults: [],     // últimas 20 mediciones (pérdida %)
  };

  // Caché con coalescencia para secciones caras: dentro del TTL se
  // devuelve el valor con su hora; vencido, una sola lectura en vuelo.
  async function cached(key, ttlMs, load) {
    const hit = state.cache.get(key);
    if (hit?.value !== undefined && now() - hit.at < ttlMs) return hit;
    if (hit?.promise) return hit.promise;
    const promise = (async () => {
      try {
        const value = await load();
        const entry = { at: now(), value };
        state.cache.set(key, entry);
        return entry;
      } catch (e) {
        const entry = { at: now(), value: null, error: e?.message || String(e) };
        state.cache.set(key, entry);
        return entry;
      }
    })();
    state.cache.set(key, { ...(hit || {}), promise });
    return promise;
  }

  function cpuSection() {
    const cpus = os.cpus();
    const cores = cpus.map((cpu, i) => {
      const total = Object.values(cpu.times).reduce((a, b) => a + b, 0);
      const idle = cpu.times.idle || 0;
      const prev = state.prevCpu?.[i];
      let percent = null;
      if (prev && total > prev.total) {
        percent = clampPct(100 * (1 - (idle - prev.idle) / (total - prev.total)));
      }
      return { percent, total, idle };
    });
    state.prevCpu = cores.map(({ total, idle }) => ({ total, idle }));
    const valid = cores.map((c) => c.percent).filter((p) => p != null);
    return {
      percent: valid.length
        ? clampPct(valid.reduce((a, b) => a + b, 0) / valid.length) : null,
      cores: cores.map((c) => c.percent),
      coreCount: cpus.length,
      model: cpus[0]?.model || null,
    };
  }

  function ramSection(meminfo) {
    const total = os.totalmem();
    const free = meminfo?.memAvailable ?? os.freemem();
    return {
      total, free, used: total - free,
      usedPercent: total ? clampPct(100 * (1 - free / total)) : null,
    };
  }

  function diskUsage() {
    let roots = [];
    if (platform === 'win32') {
      roots = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
        .map((d) => `${d}:\\`).filter((d) => existsSync(d));
    } else if (platform === 'darwin') {
      roots = ['/'];
      try {
        roots.push(...readdirSync('/Volumes').map((v) => join('/Volumes', v)));
      } catch { /* sin /Volumes */ }
    } else {
      roots = ['/'];
      try {
        for (const line of readFileSync('/proc/mounts', 'utf8').split('\n')) {
          const parts = line.trim().split(/\s+/);
          if (parts.length >= 3 && /^(ext\d|xfs|btrfs|zfs|ntfs|vfat|exfat|f2fs)$/.test(parts[2])) {
            const mount = parts[1].replace(/\\040/g, ' ');
            if (!roots.includes(mount)) roots.push(mount);
          }
        }
      } catch { /* solo / */ }
    }
    const seen = new Set(); const out = [];
    for (const path of roots.slice(0, 12)) {
      try {
        const s = statfsSync(path);
        const total = s.blocks * s.bsize;
        const free = s.bfree * s.bsize;
        if (!total || seen.has(`${total}:${free}`)) continue;
        seen.add(`${total}:${free}`);
        out.push({ path, total, free, used: total - free,
          usedPercent: clampPct(100 * (1 - free / total)) });
      } catch { /* montaje sin statfs */ }
    }
    return out;
  }

  function withRates(items, prevMap, rxKey, txKey, atMs = now()) {
    const at = atMs;
    let totalRx = 0; let totalTx = 0; let anyRx = false; let anyTx = false;
    const out = items.map((item) => {
      const prev = prevMap.get(item.name);
      const elapsed = prev ? (at - prev.at) / 1000 : 0;
      // Contadores cacheados (Windows/macOS cada 2 s): misma hora =
      // misma tasa, no cero ni pico al refrescar.
      const sameReading = prev && prev.at === at;
      const rxRate = sameReading ? prev.rxRate
        : prev ? rateOf(item[rxKey], prev.rx, elapsed) : null;
      const txRate = sameReading ? prev.txRate
        : prev ? rateOf(item[txKey], prev.tx, elapsed) : null;
      if (!sameReading) {
        prevMap.set(item.name, { rx: item[rxKey], tx: item[txKey], at, rxRate, txRate });
      }
      if (rxRate != null) { totalRx += rxRate; anyRx = true; }
      if (txRate != null) { totalTx += txRate; anyTx = true; }
      return { ...item, rxRate, txRate };
    });
    // Limpiar interfaces/discos que desaparecieron.
    for (const name of prevMap.keys()) {
      if (!items.some((i) => i.name === name)) prevMap.delete(name);
    }
    return { items: out, rxRate: anyRx ? totalRx : null, txRate: anyTx ? totalTx : null };
  }

  async function linuxProcesses(totalMem) {
    const entries = await readdir('/proc').catch(() => []);
    const pids = entries.filter((e) => /^\d+$/.test(e)).slice(0, 2000);
    const at = now();
    const items = [];
    await Promise.all(pids.map(async (pidText) => {
      try {
        const [stat, status] = await Promise.all([
          readFile(`/proc/${pidText}/stat`, 'utf8'),
          readFile(`/proc/${pidText}/status`, 'utf8').catch(() => ''),
        ]);
        const close = stat.lastIndexOf(')');
        const name = stat.slice(stat.indexOf('(') + 1, close);
        const fields = stat.slice(close + 2).split(/\s+/);
        // fields[11]=utime, [12]=stime (ticks, USER_HZ=100 en la práctica)
        const cpuSeconds = (Number(fields[11]) + Number(fields[12])) / 100;
        const rssMatch = status.match(/^VmRSS:\s+(\d+)\s*kB/m);
        const memBytes = rssMatch ? Number(rssMatch[1]) * 1024 : 0;
        const pid = Number(pidText);
        const prev = state.prevProcCpu.get(pid);
        let cpuPercent = null;
        if (prev && at > prev.at && cpuSeconds >= prev.cpuSeconds) {
          cpuPercent = clampPct(
            100 * (cpuSeconds - prev.cpuSeconds) / ((at - prev.at) / 1000));
        }
        state.prevProcCpu.set(pid, { cpuSeconds, at });
        items.push({ pid, name, cpuPercent, memBytes,
          memPercent: totalMem ? clampPct(100 * memBytes / totalMem) : null });
      } catch { /* proceso terminó o sin permiso */ }
    }));
    for (const pid of state.prevProcCpu.keys()) {
      if (!items.some((i) => i.pid === pid)) state.prevProcCpu.delete(pid);
    }
    return items;
  }

  function topProcesses(items, at) {
    const byCpu = [...items]
      .sort((a, b) => (b.cpuPercent ?? -1) - (a.cpuPercent ?? -1)).slice(0, 5);
    const byMem = [...items]
      .sort((a, b) => (b.memBytes ?? 0) - (a.memBytes ?? 0)).slice(0, 5);
    return { count: items.length, topCpu: byCpu, topMem: byMem,
      at: new Date(at).toISOString() };
  }

  // Windows: una sola llamada PowerShell cada 2 s trae procesos, red,
  // disco I/O, swap y batería. Temperatura ACPI cada 10 s aparte.
  const WINDOWS_SCRIPT = [
    '$ErrorActionPreference="SilentlyContinue"',
    '$procs=@(Get-Process | Select-Object @{n="pid";e={$_.Id}},@{n="name";e={$_.ProcessName}},@{n="cpuSeconds";e={$_.CPU}},@{n="memBytes";e={$_.WorkingSet64}})',
    '$net=@(Get-NetAdapterStatistics | Select-Object @{n="name";e={$_.Name}},@{n="rxBytes";e={$_.ReceivedBytes}},@{n="txBytes";e={$_.SentBytes}})',
    '$diskIo=$null; try { $c=Get-Counter "\\PhysicalDisk(_Total)\\Disk Read Bytes/sec","\\PhysicalDisk(_Total)\\Disk Write Bytes/sec" -ErrorAction Stop; $diskIo=@{readRate=[math]::Round($c.CounterSamples[0].CookedValue);writeRate=[math]::Round($c.CounterSamples[1].CookedValue)} } catch {}',
    '$page=@(Get-CimInstance Win32_PageFileUsage); $swap=$null; if($page.Count){ $t=($page|Measure-Object AllocatedBaseSize -Sum).Sum*1MB; $u=($page|Measure-Object CurrentUsage -Sum).Sum*1MB; $swap=@{total=$t;used=$u;free=$t-$u;usedPercent=if($t){[math]::Round(100*$u/$t,1)}else{$null}} }',
    '$b=Get-CimInstance Win32_Battery | Select-Object -First 1; $battery=$null; if($b){ $battery=@{percent=$b.EstimatedChargeRemaining;charging=($b.BatteryStatus -eq 2)} }',
    '[pscustomobject]@{processes=$procs;network=$net;diskIo=$diskIo;swap=$swap;battery=$battery} | ConvertTo-Json -Compress -Depth 4',
  ].join('; ');

  async function windowsSlow() {
    const r = await execImpl('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-Command', WINDOWS_SCRIPT]);
    if (!r.ok) throw new Error(r.error || 'PowerShell no respondió');
    const text = String(r.stdout || '');
    const parsed = JSON.parse(text.slice(text.indexOf('{')));
    const at = now();
    const items = (Array.isArray(parsed.processes) ? parsed.processes : [])
      .filter((p) => p && Number.isInteger(p.pid))
      .map((p) => {
        const prev = state.prevProcCpu.get(p.pid);
        let cpuPercent = null;
        if (prev && p.cpuSeconds != null && at > prev.at
          && p.cpuSeconds >= prev.cpuSeconds) {
          cpuPercent = clampPct(
            100 * (p.cpuSeconds - prev.cpuSeconds) / ((at - prev.at) / 1000));
        }
        if (p.cpuSeconds != null) {
          state.prevProcCpu.set(p.pid, { cpuSeconds: p.cpuSeconds, at });
        }
        return { pid: p.pid, name: String(p.name || `PID ${p.pid}`),
          cpuPercent, memBytes: Number(p.memBytes) || 0,
          memPercent: clampPct(100 * (Number(p.memBytes) || 0) / os.totalmem()) };
      });
    return { ...parsed, processItems: items, processAt: at };
  }

  async function macSlow() {
    const [ps, netstat, swapOut, batt] = await Promise.all([
      execImpl('ps', ['-Ao', 'pid=,pcpu=,pmem=,rss=,comm=']),
      execImpl('netstat', ['-ib']),
      execImpl('sysctl', ['-n', 'vm.swapusage']),
      execImpl('pmset', ['-g', 'batt']),
    ]);
    return {
      processItems: ps.ok ? parsePsTop(ps.stdout, os.totalmem()) : [],
      processAt: now(),
      network: netstat.ok ? parseNetstatInterfaces(netstat.stdout) : [],
      swap: swapOut.ok ? parseSwapUsage(swapOut.stdout) : null,
      battery: batt.ok ? parsePmsetBattery(batt.stdout) : null,
    };
  }

  function linuxSensors() {
    let temperature = null;
    const fans = [];
    try {
      for (const zone of readdirSync('/sys/class/thermal')) {
        if (!zone.startsWith('thermal_zone')) continue;
        try {
          const milli = Number(readFileSync(`/sys/class/thermal/${zone}/temp`, 'utf8').trim());
          if (Number.isFinite(milli) && milli > 0) {
            const celsius = Math.round(milli / 100) / 10;
            if (!temperature || celsius > temperature.celsius) {
              temperature = { celsius, source: 'thermal_zone' };
            }
          }
        } catch { /* zona sin lectura */ }
      }
    } catch { /* sin thermal */ }
    try {
      for (const hwmon of readdirSync('/sys/class/hwmon')) {
        const base = `/sys/class/hwmon/${hwmon}`;
        let chip = hwmon;
        try { chip = readFileSync(`${base}/name`, 'utf8').trim() || hwmon; } catch { /* ok */ }
        for (const file of readdirSync(base)) {
          const m = file.match(/^fan(\d+)_input$/);
          if (!m) continue;
          try {
            let label = `${chip} fan${m[1]}`;
            try { label = readFileSync(`${base}/fan${m[1]}_label`, 'utf8').trim() || label; } catch { /* ok */ }
            const rpm = Number(readFileSync(`${base}/${file}`, 'utf8').trim());
            if (Number.isFinite(rpm)) fans.push({ label, rpm: Math.round(rpm) });
          } catch { /* sin lectura */ }
        }
      }
    } catch { /* sin hwmon */ }
    return { temperature, fans: fans.slice(0, 8) };
  }

  function linuxBattery() {
    try {
      for (const name of readdirSync('/sys/class/power_supply')) {
        const base = `/sys/class/power_supply/${name}`;
        if (!existsSync(`${base}/capacity`)) continue;
        const type = existsSync(`${base}/type`)
          ? readFileSync(`${base}/type`, 'utf8').trim() : '';
        if (type && type !== 'Battery') continue;
        const percent = Number(readFileSync(`${base}/capacity`, 'utf8').trim());
        const status = existsSync(`${base}/status`)
          ? readFileSync(`${base}/status`, 'utf8').trim() : '';
        if (Number.isFinite(percent)) {
          return { percent, charging: /charging|full/i.test(status) };
        }
      }
    } catch { /* sin batería */ }
    return null;
  }

  async function gpuSection() {
    const entry = await cached('gpu', 5000, async () => {
      const r = await execImpl('nvidia-smi',
        ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,fan.speed,power.draw',
         '--format=csv,noheader,nounits']);
      if (r.ok) {
        const base = parseNvidiaSmi(r.stdout);
        if (base) {
          const cols = String(r.stdout).trim().split('\n')[0].split(',');
          const fan = Number(cols[5]);
          const watts = Number(cols[6]);
          return { ...base, percent: clampPct(base.percent),
            fanPercent: Number.isFinite(fan) ? clampPct(fan) : null,
            powerW: Number.isFinite(watts) ? Math.round(watts * 10) / 10 : null };
        }
      }
      if (platform === 'linux') {
        try {
          for (const card of readdirSync('/sys/class/drm')) {
            if (!/^card\d+$/.test(card)) continue;
            const device = `/sys/class/drm/${card}/device`;
            const readNum = (p) => {
              try { return Number(readFileSync(p, 'utf8').trim()); } catch { return null; }
            };
            const busy = readNum(`${device}/gpu_busy_percent`);
            if (busy == null) continue;
            let vendor = null;
            try { vendor = readFileSync(`${device}/vendor`, 'utf8').trim(); } catch { /* ok */ }
            const vramUsed = readNum(`${device}/mem_info_vram_used`);
            const vramTotal = readNum(`${device}/mem_info_vram_total`);
            return {
              name: vendor === '0x1002' ? 'AMD GPU'
                : vendor === '0x8086' ? 'Intel GPU' : `GPU ${card}`,
              percent: clampPct(busy),
              memUsedMB: vramUsed ? Math.round(vramUsed / 1048576) : null,
              memTotalMB: vramTotal ? Math.round(vramTotal / 1048576) : null,
              temperatureC: (() => {
                try {
                  for (const hw of readdirSync(`${device}/hwmon`)) {
                    const t = readNum(`${device}/hwmon/${hw}/temp1_input`);
                    if (t != null) return Math.round(t / 100) / 10;
                  }
                } catch { /* sin hwmon */ }
                return null;
              })(),
              fanPercent: null,
              powerW: (() => {
                try {
                  for (const hw of readdirSync(`${device}/hwmon`)) {
                    const w = readNum(`${device}/hwmon/${hw}/power1_average`);
                    if (w != null) return Math.round(w / 100000) / 10;
                  }
                } catch { /* sin hwmon */ }
                return null;
              })(),
            };
          }
        } catch { /* sin drm */ }
      }
      return null;
    });
    return entry.value ?? null;
  }

  // Ping cada 5 s (cacheado): TCP a pingHost:443 con timeout corto.
  // La pérdida es sobre las últimas 20 mediciones reales.
  async function pingSection() {
    const entry = await cached('ping', 5000, async () => {
      const impl = pingImpl || ((host, port, opts) => defaultPingHost(host, port, opts));
      const r = await impl(pingHost, 443, { timeoutMs: 1500 });
      state.pingResults.push({ ok: r?.ok === true });
      if (state.pingResults.length > 20) state.pingResults.shift();
      return {
        host: pingHost,
        ok: r?.ok === true,
        ms: r?.ok ? Math.round(r.ms) : null,
        lossPercent: pingLossPercent(state.pingResults),
        samples: state.pingResults.length,
        error: r?.ok ? null : (r?.error || 'Sin respuesta'),
        at: new Date(now()).toISOString(),
      };
    });
    return entry.value ?? { host: pingHost, ok: false, ms: null,
      lossPercent: pingLossPercent(state.pingResults),
      samples: state.pingResults.length,
      error: entry.error || 'Sin respuesta', at: null };
  }

  async function collect() {
    const atMs = now();
    const errors = {};
    let meminfo = null;
    let swap = null;
    let networkItems = [];
    let diskIo = null;
    let processItems = [];
    let processAt = atMs;
    let battery = null;
    let networkAt = atMs;
    let temperature = null;
    let fans = [];

    if (platform === 'linux') {
      try { meminfo = parseMeminfo(readFileSync('/proc/meminfo', 'utf8')); }
      catch { /* sin /proc */ }
      swap = meminfo?.swap ?? null;
      try {
        networkItems = parseProcNetDev(readFileSync('/proc/net/dev', 'utf8'))
          .filter((i) => i.name !== 'lo');
      } catch { errors.network = 'No pude leer /proc/net/dev'; }
      try {
        const disks = parseDiskstats(readFileSync('/proc/diskstats', 'utf8'));
        const rated = withRates(disks, state.prevDiskIo, 'readBytes', 'writeBytes');
        diskIo = { readRate: rated.rxRate, writeRate: rated.txRate,
          devices: rated.items.map(({ name, rxRate, txRate }) =>
            ({ name, readRate: rxRate, writeRate: txRate })) };
      } catch { errors.diskIo = 'No pude leer /proc/diskstats'; }
      processItems = await linuxProcesses(os.totalmem()).catch((e) => {
        errors.processes = e.message; return [];
      });
      ({ temperature, fans } = linuxSensors());
      const batt = await cached('battery', 10000, async () => linuxBattery());
      battery = batt.value ?? null;
    } else if (platform === 'win32') {
      const slow = await cached('windows-slow', 2000, windowsSlow);
      if (slow.error) errors.windows = slow.error;
      const data = slow.value || {};
      networkItems = Array.isArray(data.network) ? data.network : [];
      diskIo = data.diskIo || null;
      swap = data.swap || null;
      battery = data.battery || null;
      processItems = data.processItems || [];
      processAt = data.processAt || slow.at || atMs;
      networkAt = slow.at || atMs;
      const temp = await cached('windows-temp', 10000, async () => {
        const r = await execImpl('powershell.exe', ['-NoProfile', '-NonInteractive',
          '-Command', '(Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentTemperature']);
        return r.ok ? parseWindowsTemperature(r.stdout) : null;
      });
      temperature = temp.value ?? null;
    } else if (platform === 'darwin') {
      const slow = await cached('mac-slow', 2000, macSlow);
      if (slow.error) errors.mac = slow.error;
      const data = slow.value || {};
      networkItems = (data.network || []).filter((i) => i.name !== 'lo0');
      swap = data.swap || null;
      battery = data.battery || null;
      processItems = data.processItems || [];
      processAt = data.processAt || slow.at || atMs;
      networkAt = slow.at || atMs;
      errors.diskIo = 'macOS no expone lectura/escritura de disco sin herramientas extra';
    }

    const net = withRates(networkItems, state.prevNet, 'rxBytes', 'txBytes', networkAt);
    const addresses = {};
    for (const [name, list] of Object.entries(os.networkInterfaces())) {
      const ipv4 = (list || []).filter((a) => a.family === 'IPv4' && !a.internal)
        .map((a) => a.address);
      if (ipv4.length) addresses[name] = ipv4;
    }
    const disks = diskUsage();
    const [gpu, activeWin, audio, obsState, ping] = await Promise.all([
      gpuSection().catch(() => null),
      activeWindowProvider
        ? cached('active-window', 2000, activeWindowProvider)
          .then((e) => e.value ?? null)
        : Promise.resolve(null),
      audioProvider
        ? cached('audio', 3000, audioProvider).then((e) => e.value ?? null)
        : Promise.resolve(null),
      obs?.configured
        ? cached('obs', 2000, () => obs.state()).then((e) => e.value ?? null)
        : Promise.resolve(obs ? { configured: false, connected: false } : null),
      pingSection().catch(() => null),
    ]);

    state.seq += 1;
    return {
      at: new Date(atMs).toISOString(),
      seq: state.seq,
      intervalMs: PC_LIVE_INTERVAL_MS,
      hostname: os.hostname(),
      platform,
      uptimeSec: Math.round(os.uptime()),
      load: os.loadavg().map((n) => Math.round(n * 100) / 100),
      cpu: cpuSection(),
      ram: ramSection(meminfo),
      swap,
      disks,
      disk: disks[0] ? { ...disks[0],
        readRate: diskIo?.readRate ?? null,
        writeRate: diskIo?.writeRate ?? null } : null,
      diskIo,
      network: {
        interfaces: net.items.map((i) => ({ ...i, addresses: addresses[i.name] || [] })),
        rxRate: net.rxRate,
        txRate: net.txRate,
        ping,
      },
      gpu,
      temperature,
      fans,
      battery,
      processes: topProcesses(processItems, processAt),
      activeWindow: activeWin?.ok
        ? { app: activeWin.app || '', title: activeWin.title || '',
            pid: activeWin.pid ?? null }
        : activeWin ? { error: activeWin.error || 'Sin ventana activa legible' } : null,
      audio: audio?.ok
        ? { volume: audio.volume ?? null, muted: Boolean(audio.muted),
            micMuted: audio.micMuted ?? null,
            apps: (audio.apps || []).slice(0, 6) }
        : audio ? { error: audio.error || 'Audio no disponible' } : null,
      obs: obsState ? {
        configured: Boolean(obsState.configured),
        connected: Boolean(obsState.connected),
        currentScene: obsState.currentScene ?? null,
        recording: Boolean(obsState.recording),
        streaming: Boolean(obsState.streaming),
        recordTimecode: obsState.recordTimecode ?? null,
        streamTimecode: obsState.streamTimecode ?? null,
        stats: obsState.stats ?? null,
        error: obsState.ok === false ? (obsState.error || null) : null,
      } : null,
      ...(Object.keys(errors).length ? { errors } : {}),
    };
  }

  // Semilla de CPU: la primera muestra ya trae porcentaje real.
  cpuSection();
  return collect;
}
