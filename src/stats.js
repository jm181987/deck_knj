import os from 'node:os';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statfsSync } from 'node:fs';
import { join } from 'node:path';

// Stats reales de la PC sin dependencias. Todo best-effort: si una métrica
// no se puede leer en ese SO, va null y el widget lo muestra como «—».

let lastCpu = null;
function cpuPercent() {
  const totals = os.cpus().reduce((acc, c) => {
    for (const k of Object.keys(c.times)) acc[k] = (acc[k] || 0) + c.times[k];
    return acc;
  }, {});
  const total = Object.values(totals).reduce((a, b) => a + b, 0);
  const idle = totals.idle || 0;
  let percent = null;
  if (lastCpu && total > lastCpu.total) {
    percent = Math.round(100 * (1 - (idle - lastCpu.idle) / (total - lastCpu.total)));
  }
  lastCpu = { total, idle };
  return percent === null ? null : Math.max(0, Math.min(100, percent));
}

function disk() {
  try {
    const path = process.platform === 'win32' ? (process.env.SystemDrive || 'C:') + '\\' : '/';
    const s = statfsSync(path);
    const total = s.blocks * s.bsize;
    const free = s.bfree * s.bsize;
    return { path, total, free, usedPercent: total ? Math.round(100 * (1 - free / total)) : null };
  } catch { return null; }
}

cpuPercent(); // semilla: la primera medición real ya trae porcentaje

export function parseThermalLinux(readDir = () => readdirSync('/sys/class/thermal'),
  read = (f) => readFileSync(f, 'utf8')) {
  try {
    let best = null;
    for (const name of readDir()) {
      if (!name.startsWith('thermal_zone')) continue;
      try {
        const milli = Number(read(`/sys/class/thermal/${name}/temp`).trim());
        if (Number.isFinite(milli) && milli > 0) {
          const celsius = Math.round(milli / 100) / 10;
          if (best === null || celsius > best) best = celsius;
        }
      } catch { /* zona sin lectura */ }
    }
    return best === null ? null : { celsius: best, source: 'thermal_zone' };
  } catch { return null; }
}

export function parseWindowsTemperature(output) {
  const value = Number(String(output || '').trim().replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  // MSAcpi_ThermalZoneTemperature viene en décimas de Kelvin.
  const celsius = Math.round((value / 10 - 273.15) * 10) / 10;
  return celsius > 0 && celsius < 130 ? { celsius, source: 'acpi' } : null;
}

let tempCache = { at: 0, value: null };
async function temperature() {
  if (Date.now() - tempCache.at < 30000) return tempCache.value;
  let value = null;
  if (process.platform === 'linux') {
    value = parseThermalLinux();
  } else if (process.platform === 'win32') {
    const out = await run('powershell', ['-NoProfile', '-Command',
      '(Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentTemperature']);
    value = out ? parseWindowsTemperature(out) : null;
  }
  // macOS no expone temperatura sin herramientas de terceros/sudo: null honesto.
  tempCache = { at: Date.now(), value };
  return value;
}

let lastNet = null;
let netCountersCache = { at: 0, value: null };
async function netCounters() {
  if (Date.now() - netCountersCache.at < 5000) return netCountersCache.value;
  let value = null;
  if (process.platform === 'win32') {
    const out = await run('powershell', ['-NoProfile', '-Command',
      '$s=Get-NetAdapterStatistics -ErrorAction SilentlyContinue; if($s){ "$((($s|Measure-Object ReceivedBytes -Sum).Sum)) $(($s|Measure-Object SentBytes -Sum).Sum))" }']);
    const m = out?.trim().match(/^([\d.]+)\s+([\d.]+)$/);
    if (m) value = { rx: Number(m[1]), tx: Number(m[2]) };
  } else if (process.platform === 'darwin') {
    const out = await run('netstat', ['-ib']);
    if (out) {
      let rx = 0, tx = 0, found = false;
      for (const line of out.split('\n').slice(1)) {
        const cols = line.trim().split(/\s+/);
        // Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll
        if (cols.length < 10 || cols[0] === 'lo0' || !cols[2].startsWith('<Link')) continue;
        const ibytes = Number(cols[6]), obytes = Number(cols[9]);
        if (Number.isFinite(ibytes) && Number.isFinite(obytes)) {
          rx += ibytes; tx += obytes; found = true;
        }
      }
      if (found) value = { rx, tx };
    }
  }
  netCountersCache = { at: Date.now(), value };
  return value;
}

async function network() {
  const addresses = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) addresses.push({ name, address: a.address });
    }
  }
  let rxRate = null, txRate = null;
  if (process.platform === 'linux') {
    try {
      let rx = 0, tx = 0;
      for (const line of readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2)) {
        const [iface, rest] = line.split(':');
        if (!rest || iface.trim() === 'lo') continue;
        const cols = rest.trim().split(/\s+/).map(Number);
        rx += cols[0]; tx += cols[8];
      }
      const now = Date.now();
      if (lastNet && now > lastNet.at) {
        rxRate = Math.round((rx - lastNet.rx) / ((now - lastNet.at) / 1000));
        txRate = Math.round((tx - lastNet.tx) / ((now - lastNet.at) / 1000));
      }
      lastNet = { rx, tx, at: now };
    } catch { /* sin /proc: solo direcciones */ }
  } else {
    const counters = await netCounters();
    if (counters) {
      const now = Date.now();
      if (lastNet && now > lastNet.at && counters.rx >= lastNet.rx && counters.tx >= lastNet.tx) {
        rxRate = Math.round((counters.rx - lastNet.rx) / ((now - lastNet.at) / 1000));
        txRate = Math.round((counters.tx - lastNet.tx) / ((now - lastNet.at) / 1000));
      }
      lastNet = { rx: counters.rx, tx: counters.tx, at: now };
    }
  }
  return { addresses, rxRate, txRate };
}

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 4000, windowsHide: true }, (err, stdout) =>
    resolve(err ? null : String(stdout)));
});

// Procesos individuales con pid (v0.9.0): el widget process-control
// necesita el pid real de cada proceso, no el total agrupado por nombre.
export function parseTasklist(output) {
  const value = [];
  for (const line of String(output || '').split('\n')) {
    const m = line.match(/^"([^"]+)","(\d+)","[^"]*","[^"]*","([\d.,]+) K"/);
    if (!m) continue;
    value.push({
      name: m[1], pid: Number(m[2]), cpu: null,
      mem: Number(m[3].replace(/[.,]/g, '')) * 1024,
    });
  }
  return value.sort((a, b) => b.mem - a.mem).slice(0, 6);
}
export function parsePsProcesses(output) {
  return String(output || '').split('\n').slice(1, 60)
    .map((l) => l.trim().match(/^(\d+)\s+([\d.]+)\s+([\d.]+)\s+(.+)$/))
    .filter(Boolean)
    .map((m) => ({
      pid: Number(m[1]), name: m[4].split('/').pop(),
      cpu: Number(m[2]), memPercent: Number(m[3]),
    }))
    .filter((p) => p.name !== 'ps')
    .slice(0, 6);
}

let procCache = { at: 0, value: [] };
async function processes() {
  if (Date.now() - procCache.at < 5000) return procCache.value;
  let value = [];
  if (process.platform === 'win32') {
    const out = await run('tasklist', ['/fo', 'csv', '/nh']);
    if (out) value = parseTasklist(out);
  } else {
    const out = process.platform === 'darwin'
      ? await run('ps', ['-Ao', 'pid,pcpu,pmem,comm', '-r'])
      : await run('ps', ['-eo', 'pid,pcpu,pmem,comm', '--sort=-pcpu']);
    if (out) value = parsePsProcesses(out);
  }
  procCache = { at: Date.now(), value };
  return value;
}

// GPU NVIDIA vía nvidia-smi si está presente; si no, null honesto.
export function parseNvidiaSmi(output) {
  const line = String(output || '').trim().split('\n')[0] || '';
  const parts = line.split(',').map((x) => x.trim());
  if (parts.length < 5 || !parts[0]) return null;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
  return { name: parts[0], percent: num(parts[1]), memUsedMB: num(parts[2]),
    memTotalMB: num(parts[3]), temperatureC: num(parts[4]) };
}
let gpuCache = { at: 0, value: null };
async function gpu() {
  if (Date.now() - gpuCache.at < 10000) return gpuCache.value;
  const out = await run('nvidia-smi',
    ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu',
     '--format=csv,noheader,nounits']);
  gpuCache = { at: Date.now(), value: out ? parseNvidiaSmi(out) : null };
  return gpuCache.value;
}

// Batería de la PC/notebook: Linux /sys, Windows CIM, macOS pmset.
export function parsePmsetBattery(output) {
  const m = String(output || '').match(/(\d+)%;\s*([a-z ]+?);/i);
  if (!m) return null;
  return { percent: Number(m[1]), charging: /charging|charged|finishing/i.test(m[2]) && !/discharging/i.test(m[2]) };
}
export function parseWindowsBattery(output) {
  const m = String(output || '').trim().match(/^(\d+)\s+(\d+)$/);
  if (!m) return null;
  // BatteryStatus 2 = cargando/conectada; 1 = descargando.
  return { percent: Number(m[1]), charging: Number(m[2]) === 2 };
}
let pcBatteryCache = { at: 0, value: null };
async function pcBattery() {
  if (Date.now() - pcBatteryCache.at < 30000) return pcBatteryCache.value;
  let value = null;
  if (process.platform === 'linux') {
    try {
      for (const name of readdirSync('/sys/class/power_supply')) {
        const base = `/sys/class/power_supply/${name}`;
        if (!existsSync(`${base}/capacity`)) continue;
        const type = existsSync(`${base}/type`) ? readFileSync(`${base}/type`, 'utf8').trim() : '';
        if (type && type !== 'Battery') continue;
        const percent = Number(readFileSync(`${base}/capacity`, 'utf8').trim());
        const status = existsSync(`${base}/status`) ? readFileSync(`${base}/status`, 'utf8').trim() : '';
        if (Number.isFinite(percent)) {
          value = { percent, charging: /charging|full/i.test(status) };
          break;
        }
      }
    } catch { /* sin batería */ }
  } else if (process.platform === 'win32') {
    const out = await run('powershell', ['-NoProfile', '-Command',
      '$b=Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1; if($b){ "$($b.EstimatedChargeRemaining) $($b.BatteryStatus)" }']);
    value = out ? parseWindowsBattery(out) : null;
  } else if (process.platform === 'darwin') {
    const out = await run('pmset', ['-g', 'batt']);
    value = out ? parsePmsetBattery(out) : null;
  }
  pcBatteryCache = { at: Date.now(), value };
  return value;
}

// ---- Extras v0.17.0: interfaces, discos, usuarios, servicios, puertos,
// ventiladores y proceso del agente. Todo cacheado 30 s y best-effort:
// si el SO no expone algo, va null y el widget lo declara.
export function parseMounts(text) {
  const skip = new Set(['proc','sysfs','devpts','tmpfs','devtmpfs','cgroup','cgroup2',
    'securityfs','debugfs','tracefs','fusectl','configfs','pstore','bpf','ramfs',
    'hugetlbfs','mqueue','autofs','binfmt_misc','overlay','squashfs','nsfs']);
  const seen = new Set(); const out = [];
  for (const line of String(text || '').split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 3 || skip.has(parts[2])) continue;
    const mount = parts[1].replace(/\\040/g, ' ');
    if (seen.has(mount)) continue;
    seen.add(mount); out.push(mount);
  }
  return out.slice(0, 12);
}
export function parseWho(output) {
  return String(output || '').split('\n').map((line) => {
    const m = line.trim().match(/^(\S+)\s+(\S+)/);
    return m ? { name: m[1], tty: m[2] } : null;
  }).filter(Boolean).slice(0, 12);
}
export function parseQueryUser(output) {
  return String(output || '').split('\n').slice(1).map((line) => {
    const m = line.replace(/^>/, ' ').trim().match(/^(\S+)\s+(\S+)\s+\d+\s+(\S+)/);
    return m ? { name: m[1], tty: m[2], state: m[3] } : null;
  }).filter(Boolean).slice(0, 12);
}
export function parseServices(output, platform = process.platform) {
  const lines = String(output || '').split('\n').map((x) => x.trim()).filter(Boolean);
  if (!lines.length) return null;
  if (platform === 'win32') {
    const names = lines.filter((x) => !/^count$/i.test(x));
    return { count: names.length, names: names.slice(0, 12) };
  }
  if (platform === 'darwin') {
    const names = lines.slice(1).map((line) => line.split(/\s+/)[2]).filter(Boolean);
    return { count: names.length, names: names.slice(0, 12) };
  }
  const names = lines.map((line) => line.split(/\s+/)[0].replace(/\.service$/, ''))
    .filter((x) => x && !/^(UNIT|LOAD|ACTIVE|SUB)$/i.test(x));
  return names.length ? { count: names.length, names: names.slice(0, 12) } : null;
}
export function parseListeningPorts(output, platform = process.platform) {
  const out = []; const seen = new Set();
  const push = (protocol, address, port, processName = null) => {
    const p = Number(port);
    if (!(p >= 1 && p <= 65535)) return;
    const key = `${protocol}:${address}:${p}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ protocol, address, port: p, process: processName });
  };
  for (const line of String(output || '').split('\n')) {
    if (platform === 'win32') {
      const m = line.trim().match(/^(TCP|UDP)\s+(\S+):(\d+)\s+\S+(?:\s+LISTENING)?\s+(\d+)?/i);
      if (m && (m[1].toUpperCase() === 'UDP' || /LISTENING/i.test(line))) {
        push(m[1].toUpperCase(), m[2], m[3], m[4] ? `PID ${m[4]}` : null);
      }
    } else if (platform === 'darwin') {
      const m = line.match(/^(\S+)\s+\d+\s+\S+\s+\S+\s+(TCP|UDP)\s+\S+\s+\S+\s+(\S+):(\d+)(?:\s+\(LISTEN\))?/i);
      if (m) push(m[2].toUpperCase(), m[3], m[4], m[1]);
    } else {
      const m = line.trim().match(/^(tcp|udp)\S*\s+\S+\s+\d+\s+\d+\s+(\S+):(\d+)\s+\S+(?:\s+users:\(\("([^"]+)")?/i);
      if (m) push(m[1].toUpperCase(), m[2], m[3], m[4] || null);
    }
  }
  return out.sort((a, b) => a.port - b.port).slice(0, 40);
}
export function parseHwmonFans(entries) {
  return (entries || []).filter((e) => Number.isFinite(Number(e.rpm)) && Number(e.rpm) >= 0)
    .map((e) => ({ label: String(e.label || 'Ventilador'), rpm: Math.round(Number(e.rpm)) }))
    .slice(0, 8);
}
function interfacesList() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      out.push({ name, family: a.family, address: a.address,
        internal: Boolean(a.internal), mac: a.mac || null });
    }
  }
  return out.sort((a, b) => Number(a.internal) - Number(b.internal)).slice(0, 16);
}
function disksList() {
  let roots = [];
  if (process.platform === 'win32') {
    roots = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((d) => `${d}:\\`)
      .filter((d) => existsSync(d));
  } else if (process.platform === 'darwin') {
    roots = ['/', ...(() => { try {
      return readdirSync('/Volumes').map((v) => join('/Volumes', v));
    } catch { return []; } })()];
  } else {
    try { roots = parseMounts(readFileSync('/proc/mounts', 'utf8')); }
    catch { roots = ['/']; }
  }
  const seen = new Set(); const out = [];
  for (const path of roots) {
    try {
      const s = statfsSync(path);
      const total = s.blocks * s.bsize;
      const free = s.bfree * s.bsize;
      if (!total || seen.has(total + ':' + free)) continue;
      seen.add(total + ':' + free);
      out.push({ path, total, free,
        usedPercent: Math.round(100 * (1 - free / total)) });
    } catch { /* montaje sin statfs */ }
  }
  return out.slice(0, 10);
}
function fansList() {
  if (process.platform !== 'linux') return null;
  const entries = [];
  try {
    for (const hwmon of readdirSync('/sys/class/hwmon')) {
      const base = `/sys/class/hwmon/${hwmon}`;
      let chip = hwmon;
      try { chip = readFileSync(`${base}/name`, 'utf8').trim() || hwmon; } catch { /* sin name */ }
      for (const file of readdirSync(base)) {
        const m = file.match(/^fan(\d+)_input$/);
        if (!m) continue;
        let label = `${chip} fan${m[1]}`;
        try {
          label = readFileSync(`${base}/fan${m[1]}_label`, 'utf8').trim() || label;
        } catch { /* sin label */ }
        try {
          entries.push({ label, rpm: Number(readFileSync(`${base}/${file}`, 'utf8').trim()) });
        } catch { /* sin lectura */ }
      }
    }
  } catch { return null; }
  const fans = parseHwmonFans(entries);
  return fans.length ? fans : null;
}
// Sensores extra (v0.20.0) best-effort: zonas térmicas y hwmon en
// Linux, GPU AMD/Intel por sysfs, batería de la PC con salud. Lo que
// el SO no expone queda null y el widget lo declara.
export function parseThermalZones(entries) {
  return entries
    .filter((e) => Number.isFinite(e.tempC) && e.tempC > 0 && e.tempC < 150)
    .map((e) => ({ label: String(e.label || 'zona'), tempC: Math.round(e.tempC) }))
    .slice(0, 12);
}
function sensorsList() {
  if (process.platform !== 'linux') return null;
  const zones = [];
  try {
    for (const zone of readdirSync('/sys/class/thermal')) {
      if (!zone.startsWith('thermal_zone')) continue;
      try {
        const type = readFileSync(`/sys/class/thermal/${zone}/type`, 'utf8').trim();
        const milli = Number(readFileSync(`/sys/class/thermal/${zone}/temp`, 'utf8').trim());
        zones.push({ label: type || zone, tempC: milli / 1000 });
      } catch { /* zona sin lectura */ }
    }
  } catch { /* sin thermal */ }
  const hwmonTemps = [];
  try {
    for (const hwmon of readdirSync('/sys/class/hwmon')) {
      const base = `/sys/class/hwmon/${hwmon}`;
      let chip = hwmon;
      try { chip = readFileSync(`${base}/name`, 'utf8').trim() || hwmon; } catch { /* ok */ }
      for (const file of readdirSync(base)) {
        const m = file.match(/^temp(\d+)_input$/);
        if (!m) continue;
        try {
          let label = `${chip} temp${m[1]}`;
          try { label = readFileSync(`${base}/temp${m[1]}_label`, 'utf8').trim() || label; } catch { /* ok */ }
          hwmonTemps.push({ label,
            tempC: Number(readFileSync(`${base}/${file}`, 'utf8').trim()) / 1000 });
        } catch { /* sin lectura */ }
      }
    }
  } catch { /* sin hwmon */ }
  const gpus = [];
  try {
    for (const card of readdirSync('/sys/class/drm')) {
      if (!/^card\d+$/.test(card)) continue;
      const device = `/sys/class/drm/${card}/device`;
      let vendor = null;
      try { vendor = readFileSync(`${device}/vendor`, 'utf8').trim(); } catch { /* ok */ }
      const readNum = (path) => {
        try { return Number(readFileSync(path, 'utf8').trim()); } catch { return null; }
      };
      const busy = readNum(`${device}/gpu_busy_percent`);
      const vramUsed = readNum(`${device}/mem_info_vram_used`);
      const vramTotal = readNum(`${device}/mem_info_vram_total`);
      if (busy == null && vramUsed == null) continue;
      gpus.push({
        name: vendor === '0x1002' ? 'AMD GPU' : vendor === '0x8086' ? 'Intel GPU' : `GPU ${card}`,
        utilPercent: busy,
        memUsedMB: vramUsed ? Math.round(vramUsed / 1048576) : null,
        memTotalMB: vramTotal ? Math.round(vramTotal / 1048576) : null,
      });
    }
  } catch { /* sin drm */ }
  const result = {
    thermal: parseThermalZones(zones),
    hwmonTemps: parseThermalZones(hwmonTemps),
    gpus,
  };
  return (result.thermal.length || result.hwmonTemps.length || gpus.length)
    ? result : null;
}

let extrasCache = { at: 0, value: null, promise: null };
async function collectExtras() {
  if (extrasCache.value && Date.now() - extrasCache.at < 30000) return extrasCache.value;
  if (extrasCache.promise) return extrasCache.promise;
  extrasCache.promise = (async () => {
    const platform = process.platform;
    const [usersOut, servicesOut, portsOut] = await Promise.all([
      platform === 'win32' ? run('query', ['user']) : run('who', []),
      platform === 'win32'
        ? run('powershell', ['-NoProfile', '-Command',
          'Get-Service | Where-Object Status -eq Running | Select-Object -ExpandProperty Name'])
        : platform === 'darwin' ? run('launchctl', ['list'])
          : run('systemctl', ['list-units', '--type=service', '--state=running',
            '--no-legend', '--plain', '--no-pager']),
      platform === 'win32' ? run('netstat', ['-ano'])
        : platform === 'darwin' ? run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'])
          : run('ss', ['-lntu']),
    ]);
    const mem = process.memoryUsage();
    const value = {
      interfaces: interfacesList(),
      disks: disksList(),
      agent: { pid: process.pid, node: process.version,
        uptimeSec: Math.round(process.uptime()), rss: mem.rss, heapUsed: mem.heapUsed },
      users: usersOut ? (platform === 'win32' ? parseQueryUser(usersOut) : parseWho(usersOut)) : null,
      services: servicesOut ? parseServices(servicesOut, platform) : null,
      ports: portsOut ? parseListeningPorts(portsOut, platform) : null,
      fans: fansList(),
      sensors: sensorsList(),
    };
    extrasCache = { at: Date.now(), value, promise: null };
    return value;
  })().catch(() => {
    extrasCache.promise = null;
    return extrasCache.value;
  });
  return extrasCache.promise;
}

export async function collectStats() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  return {
    at: new Date().toISOString(),
    cpu: { percent: cpuPercent(), cores: os.cpus().length, model: os.cpus()[0]?.model || null },
    ram: { total: totalMem, free: freeMem, usedPercent: Math.round(100 * (1 - freeMem / totalMem)) },
    disk: disk(),
    network: await network(),
    temperature: await temperature(),
    system: {
      hostname: os.hostname(),
      platform: process.platform,
      release: os.release(),
      arch: os.arch(),
      uptimeSec: Math.round(os.uptime()),
      load: os.loadavg().map((n) => Math.round(n * 100) / 100),
    },
    processes: await processes(),
    gpu: await gpu(),
    pcBattery: await pcBattery(),
    extras: await collectExtras(),
  };
}
