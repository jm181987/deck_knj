import dgram from 'node:dgram';
import os from 'node:os';
import { connectionUrls } from './connection.js';

// Descubrimiento mDNS/Bonjour propio, sin dependencias: anuncia
// _deck-knj._tcp.local y <equipo>.local para encontrar el agente en la LAN
// sin tipear la IP. Best-effort: si el puerto 5353 no se puede abrir
// (firewall, otro servicio), el agente sigue funcionando igual.

const MULTICAST = '224.0.0.251';
const MDNS_PORT = 5353;
export const SERVICE = '_deck-knj._tcp.local';

export function hostLabel(hostname = os.hostname()) {
  const label = String(hostname).toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63);
  return label || 'deck-knj';
}

function encodeName(name) {
  const parts = [];
  for (const label of name.replace(/\.$/, '').split('.')) {
    const buf = Buffer.from(label, 'utf8');
    parts.push(Buffer.from([buf.length]), buf);
  }
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}

function decodeName(packet, offset) {
  const labels = [];
  let jumped = false, next = offset, guard = 0;
  while (offset < packet.length && guard++ < 40) {
    const len = packet[offset];
    if (len === 0) { if (!jumped) next = offset + 1; break; }
    if ((len & 0xc0) === 0xc0) {
      if (!jumped) next = offset + 2;
      offset = ((len & 0x3f) << 8) | packet[offset + 1];
      jumped = true;
      continue;
    }
    labels.push(packet.subarray(offset + 1, offset + 1 + len).toString('utf8'));
    offset += 1 + len;
  }
  return { name: labels.join('.'), next };
}

export function parseQuestions(packet) {
  if (!Buffer.isBuffer(packet) || packet.length < 12) return [];
  const qd = packet.readUInt16BE(4);
  const questions = [];
  let offset = 12;
  for (let i = 0; i < qd && offset < packet.length; i++) {
    const { name, next } = decodeName(packet, offset);
    if (next + 4 > packet.length) break;
    questions.push({ name, type: packet.readUInt16BE(next), class: packet.readUInt16BE(next + 2) });
    offset = next + 4;
  }
  return questions;
}

function record(name, type, ttl, rdata) {
  const head = Buffer.alloc(10);
  head.writeUInt16BE(type, 0);
  head.writeUInt16BE(0x8001, 2); // clase IN + cache-flush
  head.writeUInt32BE(ttl, 4);
  head.writeUInt16BE(rdata.length, 8);
  return Buffer.concat([encodeName(name), head, rdata]);
}

export function buildResponse({ port, hostname = os.hostname(), addresses = [], id = 0 }) {
  const host = `${hostLabel(hostname)}.local`;
  const instance = `Deck KNJ (${hostLabel(hostname)}).${SERVICE}`;
  const answers = [];
  answers.push(record(SERVICE, 12, 120, encodeName(instance))); // PTR
  const srv = Buffer.alloc(6);
  srv.writeUInt16BE(0, 0); srv.writeUInt16BE(0, 2); srv.writeUInt16BE(port, 4);
  answers.push(record(instance, 33, 120, Buffer.concat([srv, encodeName(host)]))); // SRV
  // TXT: cadenas con prefijo de longitud.
  const txtParts = ['path=/', 'app=deck-knj'].map((s) => Buffer.concat([Buffer.from([s.length]), Buffer.from(s)]));
  answers.push(record(instance, 16, 120, Buffer.concat(txtParts))); // TXT
  for (const address of addresses) {
    const bytes = address.split('.').map(Number);
    if (bytes.length === 4 && bytes.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      answers.push(record(host, 1, 120, Buffer.from(bytes))); // A
    }
  }
  const header = Buffer.alloc(12);
  header.writeUInt16BE(id, 0);
  header.writeUInt16BE(0x8400, 2); // respuesta + autoritativo
  header.writeUInt16BE(0, 4);
  header.writeUInt16BE(answers.length, 6);
  return Buffer.concat([header, ...answers]);
}

export function startMdns({ port, hostname = os.hostname(), log = () => {} } = {}) {
  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  const host = `${hostLabel(hostname)}.local`;
  const addresses = () => connectionUrls(port)
    .filter((u) => u.kind === 'lan' || u.kind === 'tailscale')
    .map((u) => u.address);
  const announce = () => {
    try {
      const packet = buildResponse({ port, hostname, addresses: addresses() });
      socket.send(packet, MDNS_PORT, MULTICAST);
    } catch { /* best-effort */ }
  };
  socket.on('message', (packet, rinfo) => {
    try {
      const flags = packet.length >= 4 ? packet.readUInt16BE(2) : 0;
      if (flags & 0x8000) return; // es respuesta, no consulta
      const questions = parseQuestions(packet);
      const wanted = questions.some((q) => {
        const name = q.name.toLowerCase().replace(/\.$/, '');
        return name === SERVICE || name === host || name.endsWith(`.${SERVICE}`);
      });
      if (!wanted) return;
      const id = packet.readUInt16BE(0);
      const response = buildResponse({ port, hostname, addresses: addresses(), id });
      const unicast = questions.some((q) => q.class & 0x8000);
      socket.send(response, unicast ? rinfo.port : MDNS_PORT, unicast ? rinfo.address : MULTICAST);
    } catch { /* paquete ajeno o roto: ignorar */ }
  });
  socket.on('error', (err) => log(`mDNS no disponible: ${err.message}`));
  try {
    socket.bind(MDNS_PORT, () => {
      try {
        socket.addMembership(MULTICAST);
        socket.setMulticastTTL(255);
        log(`mDNS: ${host} y ${SERVICE} (puerto ${port})`);
        announce();
      } catch (err) {
        log(`mDNS no disponible: ${err.message}`);
      }
    });
  } catch (err) {
    log(`mDNS no disponible: ${err.message}`);
  }
  const timer = setInterval(announce, 60_000);
  timer.unref?.();
  const stop = () => { clearInterval(timer); try { socket.close(); } catch { /* ya cerrado */ } };
  return { host, service: SERVICE, close: stop, stop };
}
