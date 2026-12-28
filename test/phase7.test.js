import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent, VERSION } from '../src/agent.js';
import { WIDGETS, parseSpan, isValidSpan, sanitizeGrid, isValidWidget } from '../src/widgets.js';
import { sanitizePages, TEMPLATES } from '../src/config.js';
import { ObsClient, loadObsConfig, obsAuth, encodeFrame, FrameParser } from '../src/obs.js';
import { audioStatus, audioAction, audioCommands, parseWindowsAudio, WINDOWS_AUDIO_SCRIPT } from '../src/audio.js';
import { localAiSessions, localAiDirs } from '../src/local-ai.js';
import { KnjStatus, loadKnjStatusConfig, summarizeKnjStatus } from '../src/knj-status.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'deck-p7-'));

async function startAgent(opts = {}) {
  const agent = createAgent({ dataDir: tmp(), ...opts });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  const call = async (path, { token, ...rest } = {}) => {
    const res = await fetch(base + path, {
      ...rest,
      headers: { 'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(rest.headers || {}) },
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const pair = async () => {
    const r = await call('/api/pair', { method: 'POST',
      body: JSON.stringify({ code: agent.auth.pairCode, name: 'Teléfono' }) });
    assert.equal(r.body.ok, true);
    return r.body;
  };
  return { agent, base, call, pair, close: () => agent.server.close() };
}

// Mock obs-websocket v5: handshake HTTP, Hello con auth, Identify,
// Identified y respuestas RequestResponse según el pedido.
function startObsMock({ password = 'secreto-obs' } = {}) {
  const salt = 'salt-de-prueba';
  const challenge = 'challenge-de-prueba';
  const state = { scene: 'Inicio', recording: false, streaming: false, muted: false };
  const server = createServer((socket) => {
    let head = Buffer.alloc(0);
    let upgraded = false;
    const parser = new FrameParser();
    const send = (obj) => socket.write(encodeFrame(JSON.stringify(obj), { mask: false }));
    socket.on('data', (chunk) => {
      if (!upgraded) {
        head = Buffer.concat([head, chunk]);
        const idx = head.indexOf('\r\n\r\n');
        if (idx === -1) return;
        const text = head.subarray(0, idx).toString('utf8');
        const key = text.match(/Sec-WebSocket-Key:\s*(\S+)/i)?.[1];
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
        if (msg.type !== 'text') continue;
        const { op, d } = JSON.parse(msg.text);
        if (op === 1) {
          assert.equal(d.authentication, obsAuth(password, salt, challenge));
          send({ op: 2, d: { negotiatedRpcVersion: 1 } });
        } else if (op === 6) {
          const reply = (responseData) => send({ op: 7, d: {
            requestType: d.requestType, requestId: d.requestId,
            requestStatus: { result: true, code: 100 }, responseData } });
          switch (d.requestType) {
            case 'GetSceneList':
              reply({ currentProgramSceneName: state.scene,
                scenes: [{ sceneName: 'Inicio' }, { sceneName: 'Juego' }] }); break;
            case 'GetRecordStatus':
              reply({ outputActive: state.recording, outputTimecode: '00:01:02' }); break;
            case 'GetStreamStatus':
              reply({ outputActive: state.streaming, outputTimecode: null }); break;
            case 'GetInputList':
              reply({ inputs: [{ inputName: 'Micrófono', inputKind: 'wasapi_input_capture' }] }); break;
            case 'GetInputMute': reply({ inputMuted: state.muted }); break;
            case 'SetCurrentProgramScene':
              state.scene = d.requestData.sceneName; reply({}); break;
            case 'ToggleRecord':
              state.recording = !state.recording; reply({ outputActive: state.recording }); break;
            case 'ToggleStream':
              state.streaming = !state.streaming; reply({ outputActive: state.streaming }); break;
            case 'ToggleInputMute':
              state.muted = !state.muted; reply({ inputMuted: state.muted }); break;
            default:
              send({ op: 7, d: { requestType: d.requestType, requestId: d.requestId,
                requestStatus: { result: false, code: 204, comment: 'desconocido' } } });
          }
        }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({
      server, state, url: `ws://127.0.0.1:${server.address().port}`,
    }));
  });
}

test('v0.20.0: 170 widgets y registro válido', () => {
  assert.equal(VERSION, '0.26.0');
  assert.equal(WIDGETS.length, 179);
  for (const id of ['obs-scene', 'obs-record', 'obs-stream', 'obs-mic',
    'audio-control', 'local-ai-sessions', 'knj-status']) {
    assert.ok(WIDGETS.some((w) => w.id === id), id);
  }
});

test('grilla fina: spans libres, sanitizeGrid y migración sin romper', () => {
  assert.deepEqual(parseSpan('12x6'), { cols: 12, rows: 6 });
  assert.deepEqual(parseSpan('4x2'), { cols: 4, rows: 2 });
  assert.equal(parseSpan('13x1'), null);
  assert.equal(parseSpan('0x1'), null);
  assert.equal(isValidSpan('2x1'), true);
  assert.equal(isValidWidget({ type: 'clock', span: '6x3', props: {} }), true);
  assert.equal(isValidWidget({ type: 'clock', span: '99x1', props: {} }), false);
  assert.deepEqual(
    sanitizeGrid({ portrait: { cols: 4, rows: 6 }, landscape: { cols: 12, rows: 6 } }),
    { portrait: { cols: 4, rows: 6 }, landscape: { cols: 12, rows: 6 } });
  assert.equal(sanitizeGrid({ portrait: { cols: 99, rows: 6 } }), undefined);
  assert.equal(sanitizeGrid(null), undefined);
  const pages = sanitizePages([
    { name: 'Vieja', widgets: [{ id: 'a', type: 'clock', span: '2x1', props: {} }] },
    { name: 'Fina', grid: { portrait: { cols: 6, rows: 8 } },
      widgets: [{ id: 'b', type: 'clock', span: '6x2', props: {} }] },
    { name: 'Rota', grid: { portrait: { cols: 99 } }, widgets: [] },
  ]);
  assert.equal(pages[0].grid, undefined); // layout existente intacto
  assert.deepEqual(pages[1].grid, { portrait: { cols: 6, rows: 8 } });
  assert.equal(pages[2].grid, undefined);
  const streaming = TEMPLATES.streaming();
  assert.deepEqual(streaming.grid,
    { portrait: { cols: 4, rows: 6 }, landscape: { cols: 8, rows: 4 } });
  assert.ok(streaming.widgets.every((w) => isValidWidget(w)));
  assert.ok(TEMPLATES.knj().widgets.some((w) => w.type === 'knj-status'));
});

test('OBS: auth, estado, escenas, grabar/stream/mute contra mock v5', async () => {
  const mock = await startObsMock();
  try {
    const obs = new ObsClient(loadObsConfig(
      { DECK_OBS_URL: mock.url, DECK_OBS_PASSWORD: 'secreto-obs' }));
    const state = await obs.state();
    assert.equal(state.ok, true);
    assert.equal(state.currentScene, 'Inicio');
    assert.deepEqual(state.scenes, ['Inicio', 'Juego']);
    assert.deepEqual(state.mics, [{ name: 'Micrófono', muted: false }]);
    assert.equal((await obs.action({ action: 'scene', scene: 'Juego' })).ok, true);
    assert.equal(mock.state.scene, 'Juego');
    assert.equal((await obs.action({ action: 'record-toggle' })).recording, true);
    assert.equal((await obs.action({ action: 'stream-toggle' })).streaming, true);
    assert.equal((await obs.action({ action: 'mute-toggle', input: 'Micrófono' })).muted, true);
    assert.equal((await obs.action({ action: 'borrar-todo' })).ok, false);
    // Sin contraseña cuando OBS la pide: error honesto, sin filtrar clave.
    const sinClave = new ObsClient(loadObsConfig({ DECK_OBS_URL: mock.url }));
    const denied = await sinClave.state();
    assert.equal(denied.ok, false);
    assert.match(denied.error, /editor → OBS/);
    assert.ok(!JSON.stringify(obs.status()).includes('secreto-obs'));
    obs.close(); sinClave.close();
  } finally { mock.server.close(); }
  const sinConfig = new ObsClient(loadObsConfig({}));
  assert.equal((await sinConfig.state()).configured, false);
});

test('audio: comandos fijos por SO, público honesto, mock pactl', async () => {
  assert.deepEqual(audioCommands('linux', 'vol-set', 40),
    [['pactl', ['set-sink-volume', '@DEFAULT_SINK@', '40%']]]);
  // Windows WASAPI: script fijo con nivel exacto, mic y apps.
  const winVol = audioCommands('win32', 'vol-set', 40);
  assert.equal(winVol[0][0], 'powershell.exe');
  assert.ok(winVol[0][1].includes(WINDOWS_AUDIO_SCRIPT));
  assert.deepEqual(winVol[0][1].slice(-2), ['vol-set', '40']);
  assert.deepEqual(audioCommands('win32', 'mic-mute-toggle')[0][1].slice(-1),
    ['mic-mute-toggle']);
  assert.deepEqual(audioCommands('win32', 'app-vol-set', 130, 4242)[0][1].slice(-3),
    ['app-vol-set', '4242', '100']); // clamp 0-100
  assert.deepEqual(audioCommands('win32', 'app-mute-toggle', null, 4242)[0][1].slice(-2),
    ['app-mute-toggle', '4242']);
  assert.equal(audioCommands('win32', 'app-vol-set', 40, 'x'), null);
  assert.equal(audioCommands('win32', 'app-vol-set', 40, -1), null);
  assert.equal(audioCommands('win32', 'app-mute-toggle', null, 1.5), null);
  assert.ok(WINDOWS_AUDIO_SCRIPT.endsWith(join('scripts', 'audio-windows.ps1')));
  assert.ok(existsSync(WINDOWS_AUDIO_SCRIPT));
  const ps1 = readFileSync(WINDOWS_AUDIO_SCRIPT, 'utf8');
  for (const needle of ['MMDeviceEnumerator', 'IAudioSessionManager2',
    'ISimpleAudioVolume', 'app-vol-set', 'app-mute-toggle', 'mic-mute-toggle']) {
    assert.ok(ps1.includes(needle), needle);
  }
  const calls = [];
  const execImpl = async (cmd, args) => {
    calls.push([cmd, ...args].join(' '));
    if (args[0] === 'get-sink-volume') return { ok: true, stdout: 'Volume: front-left: 32768 /  50% / -18.06 dB' };
    if (args[0] === 'get-sink-mute') return { ok: true, stdout: 'Mute: no' };
    if (args[0] === 'get-source-mute') return { ok: true, stdout: 'Mute: yes' };
    return { ok: true, stdout: '' };
  };
  const status = await audioStatus({ local: true, platform: 'linux', execImpl });
  assert.deepEqual([status.volume, status.muted, status.micMuted], [50, false, true]);
  const action = await audioAction({ action: 'mic-mute-toggle' },
    { local: true, platform: 'linux', execImpl });
  assert.equal(action.ok, true);
  assert.ok(calls.some((c) => c.includes('set-source-mute')));
  const pub = await audioStatus({ local: false, platform: 'linux', execImpl });
  assert.equal(pub.ok, false);
  assert.match(pub.error, /agente local/);
  assert.equal((await audioAction({ action: 'vol-up' },
    { local: false, platform: 'linux', execImpl })).status, 403);
});

test('audio Windows: status con apps, app-vol-set y validación', async () => {
  const calls = [];
  const execImpl = async (cmd, args) => {
    calls.push([cmd, ...args]);
    const sub = args[args.length - (args.includes('app-vol-set') ? 3 : 1)];
    const volume = args.includes('vol-set') && !args.includes('app-vol-set')
      ? Number(args[args.length - 1]) : 55;
    return { ok: true, stdout: JSON.stringify({ ok: true, volume,
      muted: false, micMuted: true,
      apps: [{ pid: 4242, name: 'spotify', volume: 70, muted: false },
        { pid: 0, name: 'Sonidos del sistema', volume: 100, muted: false }] }) };
  };
  const status = await audioStatus({ local: true, platform: 'win32', execImpl });
  assert.deepEqual([status.volume, status.muted, status.micMuted,
    status.canSetVolume, status.canMicMute, status.canAppVolume],
    [55, false, true, true, true, true]);
  assert.deepEqual(status.apps, [{ pid: 4242, name: 'spotify', volume: 70, muted: false }]);
  const app = await audioAction({ action: 'app-vol-set', pid: 4242, value: 30 },
    { local: true, platform: 'win32', execImpl });
  assert.equal(app.ok, true);
  assert.ok(calls.some((c) => c.join(' ').includes('app-vol-set 4242 30')));
  const up = await audioAction({ action: 'vol-up' },
    { local: true, platform: 'win32', execImpl });
  assert.equal(up.ok, true);
  assert.ok(calls.some((c) => c.join(' ').endsWith('vol-set 60')));
  // Validación: pid inválido, valor ausente, app en no-Windows, público.
  for (const body of [{ action: 'app-vol-set', pid: 'x', value: 10 },
    { action: 'app-vol-set', pid: 0, value: 10 },
    { action: 'app-mute-toggle', pid: -3 },
    { action: 'app-vol-set', pid: 4242 },
    { action: 'vol-set' }]) {
    const r = await audioAction(body, { local: true, platform: 'win32', execImpl });
    assert.equal(r.ok, false, JSON.stringify(body));
    assert.equal(r.status, 400);
  }
  assert.equal((await audioAction({ action: 'app-vol-set', pid: 1, value: 10 },
    { local: true, platform: 'darwin', execImpl })).status, 400);
  assert.equal((await audioAction({ action: 'app-vol-set', pid: 1, value: 10 },
    { local: false, platform: 'win32', execImpl })).status, 403);
  assert.equal(parseWindowsAudio('ruido\n{"ok":true,"volume":1}').volume, 1);
  assert.equal(parseWindowsAudio('sin json'), null);
  const failing = await audioStatus({ local: true, platform: 'win32',
    execImpl: async () => ({ ok: false, stdout: '{"ok":false,"error":"sin dispositivo"}',
      error: 'exit 1' }) });
  assert.equal(failing.ok, false);
  assert.match(failing.error, /sin dispositivo/);
});

test('sesiones IA locales: solo metadatos, rutas estándar y honesto', () => {
  const home = tmp();
  mkdirSync(join(home, '.claude', 'projects', 'proyecto'), { recursive: true });
  writeFileSync(join(home, '.claude', 'projects', 'proyecto', 's1.jsonl'), '{"secreto":1}\n');
  writeFileSync(join(home, '.claude', 'projects', 'proyecto', 's2.jsonl'), '{}\n');
  mkdirSync(join(home, '.codex', 'sessions', '2026', '12', '26'), { recursive: true });
  writeFileSync(join(home, '.codex', 'sessions', '2026', '12', '26', 'rollout-x.jsonl'), '{}\n');
  const result = localAiSessions({ env: {}, home, local: true });
  assert.equal(result.ok, true);
  assert.equal(result.tools[0].count, 2);
  assert.equal(result.tools[1].count, 1);
  assert.equal(result.tools[0].active, 2);
  assert.ok(!JSON.stringify(result).includes('secreto'));
  const empty = localAiSessions({ env: {}, home: tmp(), local: true });
  assert.equal(empty.anyFound, false);
  assert.equal(localAiSessions({ local: false }).ok, false);
  assert.match(localAiDirs({ DECK_CLAUDE_DIR: '/x' }, home)[0].dir, /\/x/);
});

test('estado KNJ: resumen saneado, token nunca sale, sin configurar honesto', async () => {
  const summary = summarizeKnjStatus({
    leads: 582, respuestas: 10, bots: { conectados: 4, nombres: ['a', 'b'] },
    token: 'no-debe-salir', nota: 'ok', largo: 'x'.repeat(100),
  });
  assert.ok(summary.some((i) => i.label === 'leads' && i.value === 582));
  assert.ok(summary.some((i) => i.label === 'bots.conectados' && i.value === 4));
  assert.ok(!JSON.stringify(summary).includes('no-debe-salir'));
  let seenAuth = null;
  const knj = new KnjStatus(loadKnjStatusConfig({
    DECK_KNJ_STATUS_URL: 'https://ejemplo.test/estado.json',
    DECK_KNJ_STATUS_TOKEN: 'token-secreto',
  }), { fetchImpl: async (url, opts) => {
    seenAuth = opts.headers.Authorization;
    return { ok: true, status: 200, json: async () => ({ leads: 5 }) };
  } });
  const state = await knj.state();
  assert.equal(seenAuth, 'Bearer token-secreto');
  assert.equal(state.ok, true);
  assert.ok(!JSON.stringify(state).includes('token-secreto'));
  assert.equal((await new KnjStatus(loadKnjStatusConfig({})).state()).configured, false);
});

test('API fase 7: rutas con token, estados honestos y config-info admin', async () => {
  const { call, pair, close } = await startAgent({ env: {} });
  try {
    assert.equal((await call('/api/obs/state')).status, 200); // loopback local = admin
    const { token } = await pair();
    const obs = await call('/api/obs/state', { token });
    assert.equal(obs.body.obs.configured, false);
    const audio = await call('/api/audio/status', { token });
    assert.equal(typeof audio.body.audio.local, 'boolean');
    const localAi = await call('/api/ai/local-sessions', { token });
    assert.equal(localAi.body.localAi.ok, true);
    const knj = await call('/api/knj/status', { token });
    assert.equal(knj.body.knj.configured, false);
    assert.equal((await call('/api/phase7/config-info', { token })).status, 401);
    const info = await call('/api/phase7/config-info'); // loopback local = admin
    assert.equal(info.status, 200);
    assert.ok(info.body.envVars.some((v) => v.name === 'DECK_OBS_URL'));
    assert.ok(info.body.envVars.some((v) => v.name === 'DECK_KNJ_STATUS_TOKEN'));
  } finally { close(); }
});

test('i18n: 25 idiomas, es/pt/en 436 claves y resto UI principal, RTL árabe/hebreo', async () => {
  const i18n = await import('../public/js/i18n.js');
  assert.equal(i18n.LANGS.length, 25);
  const keys = Object.keys(i18n.TRANSLATIONS.en);
  assert.equal(keys.length, 436);
  assert.deepEqual(Object.keys(i18n.TRANSLATIONS.pt).sort(), [...keys].sort(), 'pt');
  for (const lang of i18n.LANGS.slice(3)) {
    const dict = i18n.TRANSLATIONS[lang];
    assert.ok(Object.keys(dict).length >= 337, lang);
    assert.ok(Object.keys(dict).every((k) => keys.includes(k)), lang);
    assert.ok(Object.values(dict).every((v) => typeof v === 'string' && v.trim()), lang);
  }
  assert.deepEqual(i18n.RTL_LANGS, ['ar', 'he']);
});

test('Android fallback + instaladores: archivos y lógica presentes', () => {
  const picker = readFileSync(
    'android/app/src/main/java/site/knjpro/deck/AgentEndpointPicker.java', 'utf8');
  assert.match(picker, /deriveUsbUrl/);
  assert.match(picker, /choose/);
  const main = readFileSync(
    'android/app/src/main/java/site/knjpro/deck/MainActivity.java', 'utf8');
  assert.match(main, /probeHealth/);
  assert.match(main, /KEY_LAST_GOOD/);
  assert.ok(existsSync('android/app/src/test/java/site/knjpro/deck/AgentEndpointPickerTest.java'));
  assert.ok(existsSync('scripts/package.sh'));
  assert.ok(existsSync('.github/workflows/release-packages.yml'));
  assert.ok(existsSync('docs/INSTALACION.md'));
  const pkg = readFileSync('scripts/package.sh', 'utf8');
  for (const needle of ['windows.zip', 'linux.tar.gz', 'macos.zip', 'deck-knj.desktop']) {
    assert.ok(pkg.includes(needle), needle);
  }
});
