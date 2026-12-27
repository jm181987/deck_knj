import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent } from '../src/agent.js';
import {
  ObsClient, loadObsConfig, obsConfigFromSettings, obsAuth,
  encodeFrame, FrameParser,
} from '../src/obs.js';

const PASSWORD = 'clave-obs-secreta';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Mock obs-websocket v5 que CUENTA conexiones: la regresión de v0.15.0
// era un socket nuevo por operación («conectando varios puertos»).
function startObsMock() {
  const salt = 'salt', challenge = 'challenge';
  const state = { connections: 0, identifies: 0, requests: {}, sockets: new Set() };
  const server = createServer((socket) => {
    state.connections += 1;
    state.sockets.add(socket);
    socket.on('close', () => state.sockets.delete(socket));
    socket.on('error', () => {});
    let head = Buffer.alloc(0), upgraded = false;
    const parser = new FrameParser();
    const send = (obj) => { if (!socket.destroyed) socket.write(encodeFrame(JSON.stringify(obj), { mask: false })); };
    socket.on('data', (chunk) => {
      if (!upgraded) {
        head = Buffer.concat([head, chunk]);
        const idx = head.indexOf('\r\n\r\n');
        if (idx === -1) return;
        const key = head.subarray(0, idx).toString('utf8')
          .match(/Sec-WebSocket-Key:\s*(\S+)/i)?.[1];
        const accept = createHash('sha1')
          .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
        socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n'
          + `Connection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n`
          + 'Sec-WebSocket-Protocol: obswebsocket.json\r\n\r\n');
        upgraded = true;
        send({ op: 0, d: { obsWebSocketVersion: '5.5.2', rpcVersion: 1,
          authentication: { salt, challenge } } });
        chunk = head.subarray(idx + 4);
        if (!chunk.length) return;
      }
      for (const msg of parser.push(chunk)) {
        if (msg.type === 'close') { socket.end(); continue; }
        if (msg.type !== 'text') continue;
        const { op, d } = JSON.parse(msg.text);
        if (op === 1) {
          assert.equal(d.authentication, obsAuth(PASSWORD, salt, challenge));
          state.identifies += 1;
          send({ op: 2, d: { negotiatedRpcVersion: 1 } });
        } else if (op === 6) {
          state.requests[d.requestType] = (state.requests[d.requestType] || 0) + 1;
          if (d.requestType === 'Hang') continue; // nunca responde
          const reply = (responseData) => send({ op: 7, d: {
            requestType: d.requestType, requestId: d.requestId,
            requestStatus: { result: true, code: 100 }, responseData } });
          if (d.requestType === 'GetVersion') reply({ obsVersion: '31.0.0', obsWebSocketVersion: '5.5.2' });
          else if (d.requestType === 'GetSceneList') {
            reply({ currentProgramSceneName: 'Inicio', scenes: [{ sceneName: 'Inicio' }] });
          } else if (d.requestType === 'GetInputList') reply({ inputs: [] });
          else reply({});
        }
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    server, state, port: server.address().port,
    url: `ws://127.0.0.1:${server.address().port}`,
    dropAll() { for (const s of state.sockets) s.destroy(); },
    close() { this.dropAll(); server.close(); },
  })));
}

const clientFor = (mock, opts = {}) => new ObsClient(
  loadObsConfig({ DECK_OBS_URL: mock.url, DECK_OBS_PASSWORD: PASSWORD }),
  { reconnectBaseMs: 10, reconnectMaxMs: 50, ...opts });

test('OBS persistente: 10 state/probe concurrentes = 1 conexión', async () => {
  const mock = await startObsMock();
  const obs = clientFor(mock);
  try {
    const results = await Promise.all([
      ...Array.from({ length: 5 }, () => obs.state()),
      ...Array.from({ length: 5 }, () => obs.probe()),
    ]);
    assert.ok(results.every((r) => r.ok && r.currentScene === 'Inicio'));
    assert.equal(mock.state.connections, 1);
    assert.equal(mock.state.identifies, 1);
    // Caché corta: repetir enseguida no pide ni conecta de nuevo.
    const sceneRequests = mock.state.requests.GetSceneList;
    await obs.state(); await obs.probe();
    assert.equal(mock.state.connections, 1);
    assert.equal(mock.state.requests.GetSceneList, sceneRequests);
    // La acción reusa la misma conexión.
    assert.equal((await obs.action({ action: 'record-toggle' })).ok, true);
    assert.equal(mock.state.connections, 1);
    assert.equal(obs.status().connected, true);
    assert.ok(!JSON.stringify(obs.status()).includes(PASSWORD));
  } finally { obs.close(); mock.close(); }
});

test('OBS persistente: setConfig cierra el socket anterior y abre 1 nuevo', async () => {
  const a = await startObsMock();
  const b = await startObsMock();
  const obs = clientFor(a);
  try {
    assert.equal((await obs.state()).ok, true);
    assert.equal(a.state.connections, 1);
    obs.setConfig(obsConfigFromSettings(
      { host: '127.0.0.1', port: b.port, tls: false, password: PASSWORD }));
    await sleep(50);
    assert.equal(a.state.sockets.size, 0, 'socket anterior cerrado');
    assert.equal(obs.status().connected, false);
    const results = await Promise.all(Array.from({ length: 5 }, () => obs.state()));
    assert.ok(results.every((r) => r.ok));
    assert.equal(b.state.connections, 1);
    assert.equal(a.state.connections, 1, 'sin reconexiones al destino viejo');
  } finally { obs.close(); a.close(); b.close(); }
});

test('OBS persistente: si se cae, reconecta una sola vez con backoff', async () => {
  const mock = await startObsMock();
  const obs = clientFor(mock);
  try {
    assert.equal((await obs.state()).ok, true);
    assert.equal(mock.state.connections, 1);
    mock.dropAll();
    await sleep(30); // pasa el backoff corto del test
    const results = await Promise.all(Array.from({ length: 10 }, () => obs.state()));
    assert.ok(results.every((r) => r.ok));
    assert.equal(mock.state.connections, 2, 'una sola reconexión');
    assert.equal(mock.state.identifies, 2);
  } finally { obs.close(); mock.close(); }
});

test('OBS persistente: timeout de un request no mata la conexión', async () => {
  const mock = await startObsMock();
  const obs = clientFor(mock, { timeoutMs: 100, cacheMs: 0 });
  try {
    assert.equal((await obs.state()).ok, true);
    await assert.rejects(() => obs.request('Hang'), /no respondió a Hang/);
    assert.equal(obs.status().connected, true);
    assert.equal((await obs.state()).ok, true);
    assert.equal(mock.state.connections, 1);
  } finally { obs.close(); mock.close(); }
});

test('OBS persistente: status del editor no conecta; probe ajeno se cierra', async () => {
  const mock = await startObsMock();
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-obs-persist-')),
    env: { DECK_OBS_URL: mock.url, DECK_OBS_PASSWORD: PASSWORD },
  });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  try {
    for (let i = 0; i < 5; i += 1) {
      const res = await fetch(`${base}/api/obs/config`);
      assert.equal(res.status, 200);
      await res.json();
    }
    assert.equal(mock.state.connections, 0, 'leer estado cacheado no abre sockets');
    // Probar otra config: 1 conexión temporal que se cierra sola.
    const other = await startObsMock();
    try {
      const probe = await agent.obs.probe(obsConfigFromSettings(
        { host: '127.0.0.1', port: other.port, tls: false, password: PASSWORD }));
      assert.equal(probe.ok, true);
      await sleep(50);
      assert.equal(other.state.connections, 1);
      assert.equal(other.state.sockets.size, 0);
      assert.equal(mock.state.connections, 0);
    } finally { other.close(); }
  } finally {
    agent.obs.close();
    await new Promise((r) => agent.server.close(r));
    mock.close();
  }
});
