import { lookup } from 'node:dns/promises';
import { connect } from 'node:net';
import { isIP } from 'node:net';

// Ping externo (v0.9.0): DNS + conexión TCP a un host público, con el
// tiempo total. Solo puertos 80/443/53 y solo hosts públicos: se
// bloquean localhost, .local/.internal y rangos privados, tanto en el
// nombre como en la IP resuelta. El bloqueo vale también en el agente
// local: este endpoint es para medir sitios de internet, no para
// escanear la red del dueño (para eso ya está el panel en su PC).

export const PING_PORTS = [80, 443, 53];

export function isPrivateAddress(address) {
  const ip = String(address || '').toLowerCase().replace(/^::ffff:/, '');
  if (ip === '::1' || ip === '::') return true;
  if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) return true;
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true; // multicast/reservado
  return false;
}

export function validatePingTarget(hostRaw, portRaw) {
  const host = String(hostRaw || '').trim().toLowerCase().replace(/\.$/, '');
  const port = portRaw === undefined || portRaw === null || portRaw === ''
    ? 443 : Number(portRaw);
  if (!PING_PORTS.includes(port)) {
    return { ok: false, status: 400,
      error: `Puerto no permitido: solo ${PING_PORTS.join(', ')}.` };
  }
  if (!host || host.length > 253 || /[\s/:@?#[\]_]/.test(host)) {
    return { ok: false, status: 400,
      error: 'Host inválido: usá un dominio o IP pública, sin esquema ni ruta. Ej. ejemplo.com' };
  }
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')
      || host.endsWith('.lan') || host.endsWith('.home')) {
    return { ok: false, status: 400,
      error: 'Host local/privado bloqueado: el ping externo solo mide hosts públicos de internet.' };
  }
  if (isIP(host)) {
    if (isPrivateAddress(host)) {
      return { ok: false, status: 400,
        error: 'IP privada bloqueada: el ping externo solo mide hosts públicos de internet.' };
    }
    return { ok: true, host, port };
  }
  const labels = host.split('.');
  const validLabel = (l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l);
  if (labels.length < 2 || !labels.every(validLabel)
      || !/[a-z]/.test(labels[labels.length - 1])) {
    return { ok: false, status: 400,
      error: 'Host inválido: usá un dominio público completo. Ej. ejemplo.com' };
  }
  return { ok: true, host, port };
}

function tcpConnect(address, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: address, port });
    const timer = setTimeout(() => {
      socket.destroy();
      const err = new Error('timeout');
      err.code = 'ETIMEDOUT';
      reject(err);
    }, timeoutMs);
    socket.once('connect', () => { clearTimeout(timer); socket.destroy(); resolve(); });
    socket.once('error', (err) => { clearTimeout(timer); reject(err); });
  });
}

// Devuelve {ok, host, port, ms, address, dnsMs, tcpMs} o un error
// honesto. Los errores de red van con status 200 y ok:false (el widget
// los muestra); los de validación/bloqueo con 400.
export async function pingHost(hostRaw, portRaw, {
  timeoutMs = 4000,
  lookupImpl = (host) => lookup(host, { verbatim: true }),
  connectImpl = tcpConnect,
  now = () => Date.now(),
} = {}) {
  const target = validatePingTarget(hostRaw, portRaw);
  if (!target.ok) return target;
  const { host, port } = target;
  const started = now();
  let address = host;
  let dnsMs = 0;
  if (!isIP(host)) {
    try {
      const resolved = await lookupImpl(host);
      address = resolved?.address || null;
      dnsMs = now() - started;
    } catch {
      return { ok: false, status: 200, host, port, ms: now() - started,
        address: null, error: `No se pudo resolver ${host} por DNS.` };
    }
    if (!address) {
      return { ok: false, status: 200, host, port, ms: now() - started,
        address: null, error: `No se pudo resolver ${host} por DNS.` };
    }
    if (isPrivateAddress(address)) {
      return { ok: false, status: 400, host, port, ms: now() - started,
        address: null,
        error: 'Ese host resuelve a una IP privada y está bloqueado: el ping externo solo mide hosts públicos.' };
    }
  }
  const remaining = Math.max(250, timeoutMs - (now() - started));
  try {
    await connectImpl(address, port, remaining);
    const ms = now() - started;
    return { ok: true, status: 200, host, port, ms, address, dnsMs, tcpMs: ms - dnsMs };
  } catch (e) {
    const ms = now() - started;
    const error = e?.code === 'ETIMEDOUT'
      ? `${host}:${port} no respondió en ${timeoutMs / 1000} s.`
      : e?.code === 'ECONNREFUSED'
        ? `${host}:${port} rechazó la conexión.`
        : `No se pudo conectar a ${host}:${port}.`;
    return { ok: false, status: 200, host, port, ms, address, dnsMs, error };
  }
}
