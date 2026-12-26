import os from 'node:os';
import { execFile } from 'node:child_process';
import { readFileSync, statfsSync } from 'node:fs';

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

let lastNet = null;
function network() {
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
  }
  return { addresses, rxRate, txRate };
}

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 4000, windowsHide: true }, (err, stdout) =>
    resolve(err ? null : String(stdout)));
});

let procCache = { at: 0, value: [] };
async function processes() {
  if (Date.now() - procCache.at < 5000) return procCache.value;
  let value = [];
  if (process.platform === 'win32') {
    const out = await run('tasklist', ['/fo', 'csv', '/nh']);
    if (out) {
      const byName = new Map();
      for (const line of out.split('\n')) {
        const m = line.match(/^"([^"]+)","(\d+)","[^"]*","[^"]*","([\d.,]+) K"/);
        if (!m) continue;
        const mem = Number(m[3].replace(/[.,]/g, '')) * 1024;
        const cur = byName.get(m[1]) || { name: m[1], cpu: null, mem: 0 };
        cur.mem += mem;
        byName.set(m[1], cur);
      }
      value = [...byName.values()].sort((a, b) => b.mem - a.mem).slice(0, 6);
    }
  } else {
    const out = await run('ps', ['-eo', 'pcpu,pmem,comm', '--sort=-pcpu']);
    if (out) {
      value = out.split('\n').slice(1, 40)
        .map((l) => l.trim().match(/^([\d.]+)\s+([\d.]+)\s+(.+)$/))
        .filter(Boolean)
        .map((m) => ({ name: m[3].split('/').pop(), cpu: Number(m[1]), memPercent: Number(m[2]) }))
        .filter((p) => p.name !== 'ps')
        .slice(0, 6);
    }
  }
  procCache = { at: Date.now(), value };
  return value;
}

export async function collectStats() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  return {
    at: new Date().toISOString(),
    cpu: { percent: cpuPercent(), cores: os.cpus().length, model: os.cpus()[0]?.model || null },
    ram: { total: totalMem, free: freeMem, usedPercent: Math.round(100 * (1 - freeMem / totalMem)) },
    disk: disk(),
    network: network(),
    system: {
      hostname: os.hostname(),
      platform: process.platform,
      release: os.release(),
      arch: os.arch(),
      uptimeSec: Math.round(os.uptime()),
      load: os.loadavg().map((n) => Math.round(n * 100) / 100),
    },
    processes: await processes(),
  };
}
