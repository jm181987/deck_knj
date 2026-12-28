import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFunctionMap, qrAscii, qrMatrix, qrSvg } from '../src/qr.js';
import {
  adbReverse, adbStatus, classifyAddress, connectionUrls, parseAdbDevices,
  primaryPairingUrl,
} from '../src/connection.js';
import { buildResponse, hostLabel, parseQuestions } from '../src/mdns.js';
import { parseThermalLinux, parseWindowsTemperature } from '../src/stats.js';
import { insertionIndex, moveItem } from '../public/js/reorder.js';
import { createAgent } from '../src/agent.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(root, rel), 'utf8');

// Decodifica la matriz QR (versiones de un solo bloque) para verificar que
// el payload de pairing viaja íntegro: formato, máscara y datos.
function decodeQr(text) {
  const { version, size, modules } = qrMatrix(text);
  const fn = buildFunctionMap(version, size);
  let fmt = 0;
  const pos = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  pos.forEach(([x, y], i) => { if (modules[y][x]) fmt |= 1 << i; });
  const data5 = (fmt ^ 0x5412) >> 10;
  const mask = data5 & 7;
  const ecLevel = data5 >> 3;
  const maskBit = (x, y) => [
    (x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0,
    (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
    ((x * y) % 2 + (x * y) % 3) === 0,
    (((x * y) % 2 + (x * y) % 3) % 2) === 0,
    (((x + y) % 2 + (x * y) % 3) % 2) === 0,
  ][mask];
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fn[y][x]) bits.push(modules[y][x] ^ maskBit(x, y) ? 1 : 0);
      }
    }
  }
  const bitstr = bits.join('');
  const len = parseInt(bitstr.slice(4, 12), 2);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(parseInt(bitstr.slice(12 + i * 8, 20 + i * 8), 2));
  }
  return { version, size, mask, ecLevel, mode: bitstr.slice(0, 4), out };
}

test('QR propio: payload de pairing decodifica íntegro (EC M, modo byte)', () => {
  for (const text of [
    'http://192.168.1.50:8766/?pair=123456',
    'https://deck.knjpro.site/?pair=654321',
    'http://100.101.102.103:8766/?pair=000001',
  ]) {
    const decoded = decodeQr(text);
    assert.equal(decoded.out, text);
    assert.equal(decoded.mode, '0100');
    assert.equal(decoded.ecLevel, 0); // M
    assert.equal(decoded.size, decoded.version * 4 + 17);
  }
  assert.match(qrSvg('http://192.168.1.50:8766/?pair=123456'), /<svg/);
  assert.match(qrAscii('http://192.168.1.50:8766/?pair=123456'), /█/);
  assert.throws(() => qrMatrix('x'.repeat(300)), /demasiado largo/);
});

test('conexión: clasifica LAN, Tailscale y loopback; QR prefiere LAN', () => {
  assert.equal(classifyAddress('192.168.1.50'), 'lan');
  assert.equal(classifyAddress('10.0.0.5'), 'lan');
  assert.equal(classifyAddress('172.20.1.2'), 'lan');
  assert.equal(classifyAddress('100.101.102.103'), 'tailscale');
  assert.equal(classifyAddress('8.8.8.8'), 'other');
  const interfaces = {
    Tailscale: [{ family: 'IPv4', address: '100.101.102.103', internal: false }],
    WiFi: [{ family: 'IPv4', address: '192.168.1.50', internal: false }],
    lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
  };
  const urls = connectionUrls(8766, interfaces);
  assert.equal(urls[0].kind, 'lan');
  assert.equal(urls[1].kind, 'tailscale');
  assert.equal(primaryPairingUrl(8766, 'https://deck.knjpro.site', interfaces),
    'http://192.168.1.50:8766');
});

test('adb: parseo de dispositivos y reverse con comando fijo', async () => {
  assert.deepEqual(parseAdbDevices('List of devices attached\nabc123\tdevice\nxyz\tunauthorized\n'),
    [{ serial: 'abc123', state: 'device' }, { serial: 'xyz', state: 'unauthorized' }]);
  const calls = [];
  const run = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === 'version') return { ok: true, stdout: 'Android Debug Bridge', stderr: '' };
    if (args[0] === 'devices') return { ok: true, stdout: 'List of devices attached\nabc123\tdevice\n', stderr: '' };
    return { ok: true, stdout: '', stderr: '' };
  };
  const status = await adbStatus(run);
  assert.equal(status.present, true);
  const reverse = await adbReverse(8766, run);
  assert.equal(reverse.ok, true);
  assert.equal(reverse.url, 'http://127.0.0.1:8766');
  assert.ok(calls.some((c) => c.join(' ') === 'adb reverse tcp:8766 tcp:8766'));
  const missing = await adbReverse(8766, async () => ({ ok: false, stdout: '', stderr: '', error: 'ENOENT' }));
  assert.equal(missing.ok, false);
  assert.equal((await adbReverse(99999, run)).ok, false);
});

test('mDNS: respuesta PTR/SRV/TXT/A y parseo de consulta', () => {
  assert.equal(hostLabel('PC de Jorge'), 'pc-de-jorge');
  const packet = buildResponse({ port: 8766, hostname: 'mi-pc', addresses: ['192.168.1.50'] });
  const text = packet.toString('latin1');
  assert.ok(text.includes('_deck-knj'));
  assert.ok(text.includes('mi-pc'));
  assert.equal(packet.readUInt16BE(6), 4); // PTR + SRV + TXT + A
  // Consulta construida a mano para _deck-knj._tcp.local tipo PTR
  const name = Buffer.concat(['_deck-knj', '_tcp', 'local'].map((label) =>
    Buffer.concat([Buffer.from([label.length]), Buffer.from(label)])));
  const query = Buffer.concat([
    Buffer.from([0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]),
    name, Buffer.from([0, 0, 12, 0, 1]),
  ]);
  const questions = parseQuestions(query);
  assert.equal(questions[0].name, '_deck-knj._tcp.local');
  assert.equal(questions[0].type, 12);
});

test('temperatura: Linux thermal_zone y Windows ACPI, sin inventar', () => {
  const linux = parseThermalLinux(
    () => ['thermal_zone0', 'thermal_zone1', 'cooling_device0'],
    (f) => (f.includes('zone0') ? '45000' : '62000'));
  assert.deepEqual(linux, { celsius: 62, source: 'thermal_zone' });
  assert.equal(parseThermalLinux(() => { throw new Error('no'); }), null);
  // 3202 décimas de Kelvin = 47.05 °C
  assert.equal(parseWindowsTemperature('3202').celsius, 47.1);
  assert.equal(parseWindowsTemperature(''), null);
  assert.equal(parseWindowsTemperature('0'), null);
});

test('reorder: moveItem e insertionIndex (drag and drop)', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveItem(['a', 'b'], 0, 99), ['b', 'a']);
  const rects = [
    { left: 0, top: 0, width: 100, height: 80 },
    { left: 110, top: 0, width: 100, height: 80 },
    { left: 0, top: 90, width: 100, height: 80 },
    { left: 110, top: 90, width: 100, height: 80 },
  ];
  assert.equal(insertionIndex(rects, 20, 40), 0);
  assert.equal(insertionIndex(rects, 180, 40), 2);
  assert.equal(insertionIndex(rects, 20, 130), 2);
  assert.equal(insertionIndex(rects, 180, 200), 4);
});

test('SSE: guardar config avisa a los paneles y sube la versión', async () => {
  const agent = createAgent({ dataDir: mkdtempSync(join(tmpdir(), 'deck-')) });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  try {
    const pair = await fetch(base + '/api/pair', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: agent.auth.pairCode, name: 'Test SSE' }),
    }).then((r) => r.json());
    assert.equal(pair.ok, true);

    const controller = new AbortController();
    const res = await fetch(base + '/api/events', {
      headers: { Authorization: `Bearer ${pair.token}` },
      signal: controller.signal,
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const readEvent = async () => {
      let buffer = '';
      while (!buffer.includes('\n\n')) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      return buffer;
    };
    const hello = await readEvent();
    const helloVersion = JSON.parse(hello.match(/data: (.+)/)[1]).version;

    const cfg = await fetch(base + '/api/config', {
      headers: { Authorization: `Bearer ${pair.token}` },
    }).then((r) => r.json());
    const pages = cfg.pages.slice().reverse();
    const put = await fetch(base + '/api/config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ layout: cfg.layout, pages }),
    }).then((r) => r.json());
    assert.equal(put.ok, true);
    assert.equal(put.version, helloVersion + 1);

    const event = await readEvent();
    assert.match(event, /event: config/);
    assert.equal(JSON.parse(event.match(/data: (.+)/)[1]).version, helloVersion + 1);

    // El orden guardado persiste (reordenar páginas por drag and drop).
    const after = await fetch(base + '/api/config', {
      headers: { Authorization: `Bearer ${pair.token}` },
    }).then((r) => r.json());
    assert.equal(after.pages[0].name, pages[0].name);
    assert.equal(after.version, helloVersion + 1);
    controller.abort();
  } finally {
    agent.server.close();
  }
});

test('preview vertical: tamaño lógico real sin cqi miniatura', () => {
  const css = read('public/css/app.css');
  assert.match(css, /width:390px;height:844px/);
  assert.match(css, /width:844px;height:390px/);
  assert.doesNotMatch(css, /cqi/);
  const editor = read('public/js/editor.js');
  assert.match(editor, /PHONE_SIZE/);
  assert.match(editor, /fitPhone/);
  assert.match(editor, /attachDrag/);
  const panel = read('public/js/panel.js');
  assert.match(panel, /\/api\/events/);
  assert.match(panel, /widgetCache/);
});

test('scripts de arranque y autostart por SO', () => {
  for (const rel of ['start-deck.bat', 'start-deck.sh', 'start-deck.command',
    'scripts/autostart-windows.ps1', 'scripts/autostart-linux.sh',
    'scripts/autostart-macos.sh']) {
    assert.ok(existsSync(join(root, rel)), rel);
    assert.ok(statSync(join(root, rel)).size > 100, rel);
  }
  assert.match(read('start-deck.bat'), /src\\agent\.js/);
  assert.match(read('scripts/autostart-linux.sh'), /systemd\/user/);
  assert.match(read('scripts/autostart-macos.sh'), /LaunchAgents/);
  assert.match(read('scripts/autostart-windows.ps1'), /Startup/);
});

test('app Android: conexión, QR, reconexión, icono y workflow APK', () => {
  const activity = read('android/app/src/main/java/site/knjpro/deck/MainActivity.java');
  assert.match(activity, /GmsBarcodeScanning/);
  assert.match(activity, /onConnectionLost/);
  assert.match(activity, /KEYCODE_VOLUME_UP/);
  assert.match(activity, /FLAG_KEEP_SCREEN_ON/);
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.doesNotMatch(manifest, /android.permission.CAMERA/);
  assert.match(manifest, /@mipmap\/ic_launcher/);
  assert.match(read('android/app/build.gradle'), /play-services-code-scanner/);
  assert.match(read('android/app/build.gradle'), /versionName "0.25.0"/);
  const workflow = read('.github/workflows/android.yml');
  assert.match(workflow, /assembleDebug/);
  assert.match(workflow, /upload-artifact/);
  assert.match(workflow, /setup-java/);
});
