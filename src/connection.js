import os from 'node:os';
import { execFile } from 'node:child_process';

// Conexión teléfono <-> agente: Wi-Fi LAN, Tailscale y USB vía adb.
// Todo con comandos fijos y argumentos separados (sin shell).

export function classifyAddress(address) {
  const parts = String(address).split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return 'other';
  const [a, b] = parts;
  if (a === 100 && b >= 64 && b <= 127) return 'tailscale'; // CGNAT 100.64.0.0/10
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'lan';
  if (a === 169 && b === 254) return 'link-local';
  return 'other';
}

export function connectionUrls(port, interfaces = os.networkInterfaces()) {
  const urls = [{ url: `http://127.0.0.1:${port}`, address: '127.0.0.1', name: 'loopback', kind: 'local' }];
  for (const [name, list] of Object.entries(interfaces || {})) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      const kind = /tailscale/i.test(name) ? 'tailscale' : classifyAddress(a.address);
      urls.push({ url: `http://${a.address}:${port}`, address: a.address, name, kind });
    }
  }
  const rank = { lan: 0, tailscale: 1, other: 2, 'link-local': 3, local: 4 };
  return urls.sort((x, y) => (rank[x.kind] ?? 9) - (rank[y.kind] ?? 9));
}

// URL principal para el QR: LAN primero, después Tailscale, después pública.
export function primaryPairingUrl(port, publicUrl = null, interfaces = undefined) {
  const urls = connectionUrls(port, interfaces);
  const best = urls.find((u) => u.kind === 'lan') || urls.find((u) => u.kind === 'tailscale');
  if (best) return best.url;
  return publicUrl || urls[0].url;
}

export function parseAdbDevices(output) {
  return String(output || '').split('\n').slice(1)
    .map((line) => line.trim().match(/^(\S+)\s+(\S+)/))
    .filter(Boolean)
    .map((m) => ({ serial: m[1], state: m[2] }));
}

const defaultRun = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 6000, windowsHide: true }, (err, stdout, stderr) =>
    resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || ''),
      error: err ? err.message.split('\n')[0] : null, code: err?.code ?? null }));
});

export async function adbStatus(run = defaultRun) {
  const version = await run('adb', ['version']);
  if (!version.ok) {
    return { present: false, devices: [], error: 'adb no está instalado o no está en el PATH.' };
  }
  const list = await run('adb', ['devices']);
  const devices = list.ok ? parseAdbDevices(list.stdout) : [];
  return { present: true, devices, error: list.ok ? null : (list.error || 'adb devices falló') };
}

// USB: adb reverse hace que http://127.0.0.1:8766 en el teléfono llegue al
// agente de la PC por el cable, sin Wi-Fi. Comando fijo, puerto validado.
export async function adbReverse(port, run = defaultRun) {
  const p = Number(port);
  if (!Number.isInteger(p) || p < 1 || p > 65535) {
    return { ok: false, error: 'Puerto inválido.' };
  }
  const status = await adbStatus(run);
  if (!status.present) return { ok: false, error: status.error };
  const ready = status.devices.filter((d) => d.state === 'device');
  if (!ready.length) {
    return { ok: false, error: 'Ningún teléfono listo por USB. Activá depuración USB y aceptá la huella en el teléfono.' };
  }
  const result = await run('adb', ['reverse', `tcp:${p}`, `tcp:${p}`]);
  if (!result.ok) {
    return { ok: false, error: `adb reverse falló: ${result.stderr.trim() || result.error || 'error desconocido'}` };
  }
  return { ok: true, url: `http://127.0.0.1:${p}`, devices: ready };
}
