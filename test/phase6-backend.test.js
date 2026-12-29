import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent, VERSION } from '../src/agent.js';
import {
  ConfigStore, defaultConfig, validateConfig, sanitizeAppearance,
  TEMPLATES, TEMPLATE_META,
} from '../src/config.js';
import { AuthStore } from '../src/auth.js';
import { StatsHistory } from '../src/history.js';
import { AutomationStore } from '../src/automation.js';
import { compareSemver, parseSemver, UpdateChecker, evaluateRelease } from '../src/update.js';
import {
  controlProcess, sendKeyCombo, validateKeys, sanitizeKeyCombos, keysCommand,
} from '../src/control.js';
import { pingHost, validatePingTarget } from '../src/ping.js';
import { parsePsProcesses, parseTasklist } from '../src/stats.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'deck-p6-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startAgent(opts = {}) {
  const agent = createAgent({ dataDir: tmp(), ...opts });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  const call = async (path, { token, ...rest } = {}) => {
    const res = await fetch(base + path, {
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(rest.headers || {}),
      },
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const pair = async (name) => {
    const r = await call('/api/pair', {
      method: 'POST',
      body: JSON.stringify({ code: agent.auth.pairCode, name }),
    });
    assert.equal(r.body.ok, true);
    return r.body; // { token, deviceId }
  };
  return { agent, base, call, pair, close: () => agent.server.close() };
}

const page = (name) => [{ name, widgets: [{ id: 'w1', type: 'clock', span: '2x1', props: {} }] }];

test('auth: identityFor devuelve rol y deviceId sin romper roleFor', () => {
  const auth = new AuthStore(tmp());
  const paired = auth.pair(auth.pairCode, 'Teléfono');
  assert.deepEqual(auth.identityFor(paired.token),
    { role: 'device', deviceId: paired.deviceId });
  assert.equal(auth.roleFor(paired.token), 'device');
  assert.deepEqual(auth.identityFor(auth.adminTokenOnce),
    { role: 'admin', deviceId: null });
  assert.equal(auth.identityFor('basura'), null);
  assert.equal(auth.identityFor(null), null);
  assert.ok(auth.hasDevice(paired.deviceId));
  assert.ok(!auth.hasDevice('no-existe'));
});

test('layout por teléfono: aislamiento, admin lista, borrar vuelve al compartido', async () => {
  const { call, pair, close } = await startAgent();
  try {
    const a = await pair('A');
    const b = await pair('B');
    // v0.20.0: al emparejar ya tiene layout propio (copia inicial).
    let cfg = await call('/api/config', { token: a.token });
    assert.equal(cfg.body.layout, `device:${a.deviceId}`);
    assert.equal(cfg.body.deviceId, a.deviceId);
    assert.equal(cfg.body.hasOwnLayout, true);
    assert.equal(cfg.body.devices, undefined);
    assert.equal(cfg.body.layouts, undefined);
    const sharedName = cfg.body.pages[0].name;
    // Admin (loopback) sí ve dispositivos y layouts.
    cfg = await call('/api/config');
    assert.equal(cfg.body.layout, 'shared');
    assert.equal(cfg.body.deviceId, null);
    assert.equal(cfg.body.devices.length, 2);
    assert.deepEqual(cfg.body.layouts.sort(), [a.deviceId, b.deviceId].sort());
    // Guardar layout propio de A con apariencia propia.
    let r = await call('/api/config', {
      method: 'PUT',
      body: JSON.stringify({
        layout: `device:${a.deviceId}`, pages: page('Solo A'),
        appearance: { accent: 'rose', radius: 'round' },
      }),
    });
    assert.equal(r.body.ok, true, JSON.stringify(r.body));
    assert.equal(r.body.layout, `device:${a.deviceId}`);
    assert.equal(r.body.hasOwnLayout, true);
    // A ve lo suyo; B sigue en el compartido.
    cfg = await call('/api/config', { token: a.token });
    assert.equal(cfg.body.layout, `device:${a.deviceId}`);
    assert.equal(cfg.body.hasOwnLayout, true);
    assert.equal(cfg.body.pages[0].name, 'Solo A');
    assert.equal(cfg.body.appearance.accent, 'rose');
    cfg = await call('/api/config', { token: b.token });
    assert.equal(cfg.body.layout, `device:${b.deviceId}`);
    assert.equal(cfg.body.pages[0].name, sharedName);
    assert.notEqual(cfg.body.appearance.accent, 'rose');
    // Admin pide el layout de B: su copia inicial independiente.
    cfg = await call(`/api/config?layout=device:${b.deviceId}`);
    assert.equal(cfg.body.layout, `device:${b.deviceId}`);
    assert.equal(cfg.body.hasOwnLayout, true);
    assert.equal(cfg.body.pages[0].name, sharedName);
    assert.deepEqual(cfg.body.layouts.sort(), [a.deviceId, b.deviceId].sort());
    // B no puede pedir el layout de A; layout inexistente da 404.
    r = await call(`/api/config?layout=device:${a.deviceId}`, { token: b.token });
    assert.equal(r.status, 403);
    r = await call('/api/config', {
      method: 'PUT',
      body: JSON.stringify({ layout: 'device:noexiste', pages: page('X') }),
    });
    assert.equal(r.status, 404);
    // Apariencia global nueva no pisa la propia de A.
    r = await call('/api/config', {
      method: 'PUT',
      body: JSON.stringify({
        layout: 'shared', pages: page('Compartido'),
        appearance: { accent: 'violet', density: 'compact' },
      }),
    });
    assert.equal(r.body.ok, true);
    cfg = await call('/api/config', { token: b.token });
    assert.equal(cfg.body.pages[0].name, sharedName,
      'el layout propio de B no sigue al compartido');
    assert.equal(cfg.body.appearance.accent, 'violet',
      'la apariencia sí hereda la global hasta editar la propia');
    cfg = await call('/api/config', { token: a.token });
    assert.equal(cfg.body.pages[0].name, 'Solo A');
    assert.equal(cfg.body.appearance.accent, 'rose');
    assert.equal(cfg.body.appearance.density, 'compact'); // hereda el resto global
    // Borrar el layout propio: A vuelve al compartido. El compartido no se borra.
    r = await call(`/api/config/layout?layout=device:${a.deviceId}`, { method: 'DELETE' });
    assert.deepEqual([r.body.ok, r.body.deleted], [true, true]);
    cfg = await call('/api/config', { token: a.token });
    assert.equal(cfg.body.layout, 'shared');
    assert.equal(cfg.body.hasOwnLayout, false);
    assert.equal(cfg.body.pages[0].name, 'Compartido');
    r = await call('/api/config/layout?layout=shared', { method: 'DELETE' });
    assert.equal(r.status, 400);
  } finally { close(); }
});

test('SSE config dirigido: solo paneles afectados por el layout', async () => {
  const { agent, base, call, pair, close } = await startAgent();
  const clients = [];
  const sse = async (token) => {
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/events`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: ctrl.signal,
    });
    assert.equal(res.status, 200);
    const client = { text: '', close: () => ctrl.abort() };
    (async () => {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          client.text += decoder.decode(value, { stream: true });
        }
      } catch { /* abortado al cerrar */ }
    })();
    clients.push(client);
    return client;
  };
  const count = (client, needle) => client.text.split(needle).length - 1;
  try {
    const a = await pair('A');
    const b = await pair('B');
    const sseA = await sse(a.token);
    const sseB = await sse(b.token);
    const sseAdmin = await sse(null);
    await sleep(150);
    for (const c of [sseA, sseB, sseAdmin]) assert.match(c.text, /event: config/);
    const baseCounts = [sseA, sseB, sseAdmin].map((c) => count(c, 'event: config'));
    // Cambia el layout de A: lo reciben A y admin, no B.
    await call('/api/config', {
      method: 'PUT',
      body: JSON.stringify({ layout: `device:${a.deviceId}`, pages: page('Solo A') }),
    });
    await sleep(200);
    assert.equal(count(sseA, 'event: config'), baseCounts[0] + 1);
    assert.equal(count(sseB, 'event: config'), baseCounts[1]);
    assert.equal(count(sseAdmin, 'event: config'), baseCounts[2] + 1);
    assert.match(sseA.text, new RegExp(`"layout":"device:${a.deviceId}"`));
    // Cambia el compartido: v0.20.0 todos tienen layout propio, así que
    // solo lo recibe admin (los teléfonos ya son independientes).
    await call('/api/config', {
      method: 'PUT',
      body: JSON.stringify({ layout: 'shared', pages: page('Compartido') }),
    });
    await sleep(200);
    assert.equal(count(sseA, 'event: config'), baseCounts[0] + 1);
    assert.equal(count(sseB, 'event: config'), baseCounts[1]);
    assert.equal(count(sseAdmin, 'event: config'), baseCounts[2] + 2);
    assert.ok(agent.eventClients.size >= 3);
  } finally {
    for (const c of clients) c.close();
    close();
  }
});

test('apariencia: valores cerrados, hex válido, lo inválido se descarta', () => {
  assert.deepEqual(
    sanitizeAppearance({ accent: 'violet', radius: 'round', density: 'compact',
      fontScale: 'large', surface: 'glass', otra: 'x' }),
    { accent: 'violet', radius: 'round', density: 'compact',
      fontScale: 'large', surface: 'glass' });
  assert.deepEqual(sanitizeAppearance({ accent: '#A1b2C3' }), { accent: '#a1b2c3' });
  assert.deepEqual(sanitizeAppearance({ accent: '#abc' }), { accent: '#abc' });
  assert.deepEqual(
    sanitizeAppearance({ accent: 'rojo; }', radius: 'XL', density: 3,
      fontScale: null, surface: 'neon' }),
    {});
  assert.deepEqual(sanitizeAppearance('glass'), {});
  assert.deepEqual(sanitizeAppearance(null), {});
});

test('config vieja con apariencia inválida carga y se sanitiza', () => {
  const dir = tmp();
  const cfg = defaultConfig();
  cfg.appearance = { accent: 'inventado', radius: 'round' };
  cfg.pages[0].appearance = { surface: 'glass', density: 'enorme' };
  cfg.pages[0].widgets[0].appearance = { accent: '#12AB34', radius: 'no' };
  cfg.deviceLayouts = { abc123: { pages: page('Propio'), appearance: { accent: 'cyan', mal: 1 } } };
  writeFileSync(join(dir, 'config.json'), JSON.stringify(cfg));
  const store = new ConfigStore(dir);
  const view = store.publicView();
  assert.equal(view.appearance.accent, 'blue'); // inválido -> default
  assert.equal(view.appearance.radius, 'round');
  assert.deepEqual(view.pages[0].appearance, { surface: 'glass' });
  assert.deepEqual(view.pages[0].widgets[0].appearance, { accent: '#12ab34' });
  assert.equal(store.publicView('device:abc123').appearance.accent, 'cyan');
  assert.deepEqual(store.layoutIds(), ['abc123']);
  assert.equal(store.deleteLayout('abc123'), true);
  assert.equal(store.deleteLayout('abc123'), false);
});

test('smart-stack: items válidos ok, anidados o inválidos rechazados', () => {
  const stack = (items) => ({
    pages: [{ name: 'P', widgets: [
      { id: 's', type: 'smart-stack', span: '2x2', props: { items } },
    ] }],
  });
  const item = (type) => ({ id: 'i', type, span: '2x1', props: {},
    appearance: { accent: 'cyan' } });
  assert.deepEqual(validateConfig(stack([item('clock'), item('battery')])), []);
  assert.ok(validateConfig(stack([item('smart-stack')])).length > 0);
  assert.ok(validateConfig(stack([item('no-existe')])).length > 0);
  assert.ok(validateConfig(stack('clock')).length > 0);
  assert.ok(validateConfig({ pages: page('P'),
    deviceLayouts: { x: { pages: stack([item('no-existe')]).pages } } }).length > 0);
});

test('histórico: retención de una hora, throttle, persistencia y /api/stats', async () => {
  const dir = tmp();
  const history = new StatsHistory(dir, { minGapMs: 0, writeIntervalMs: 60_000 });
  const stats = (cpu) => ({
    cpu: { percent: cpu }, ram: { usedPercent: 50 },
    network: { rxRate: 1000, txRate: 200 }, pcBattery: { percent: 80 },
  });
  const t0 = Date.now();
  history.record(stats(10), t0);
  history.record(stats(20), t0 + 30 * 60_000);
  history.record({ cpu: {}, ram: {}, network: {}, pcBattery: null }, t0 + 61 * 60_000);
  const view = history.view(t0 + 61 * 60_000);
  assert.equal(view.samples.length, 2); // la de hace 61 min salió
  assert.equal(view.samples[0].cpu, 20);
  assert.deepEqual(
    [view.samples[1].cpu, view.samples[1].ram, view.samples[1].rx,
     view.samples[1].tx, view.samples[1].battery],
    [null, null, null, null, null]);
  assert.equal(view.samples[0].battery, 80);
  // Escritura acotada: sin flush no escribe a cada muestra; con flush sí.
  assert.equal(history.flush(), true);
  const reloaded = new StatsHistory(dir, { minGapMs: 0 });
  assert.ok(reloaded.view(t0 + 61 * 60_000).samples.length >= 2);
  // Throttle entre muestras cercanas.
  const throttled = new StatsHistory(tmp());
  assert.ok(throttled.record(stats(1), t0));
  assert.equal(throttled.record(stats(2), t0 + 1000), null);
  // La API suma history con la muestra actual.
  const { call, close } = await startAgent();
  try {
    const r = await call('/api/stats');
    assert.equal(r.body.ok, true);
    assert.ok(Array.isArray(r.body.history.samples));
    assert.ok(r.body.history.samples.length >= 1);
    const last = r.body.history.samples.at(-1);
    for (const key of ['at', 'cpu', 'ram', 'rx', 'tx', 'battery']) {
      assert.ok(key in last, `falta ${key}`);
    }
  } finally { close(); }
});

test('notificaciones: persistentes con leído/no leído y migración', async () => {
  // Migración desde history kind=notify: entran leídas, historial intacto.
  const dir = tmp();
  writeFileSync(join(dir, 'automation.json'), JSON.stringify({
    rules: [],
    history: [
      { at: '2026-12-26T10:00:00.000Z', ruleId: 'r1', ruleName: 'Vieja',
        kind: 'notify', ok: true, detail: 'Notificación: Hola', message: 'Hola' },
      { at: '2026-12-26T10:01:00.000Z', ruleId: 'r1', ruleName: 'Vieja',
        kind: 'action', ok: true, detail: 'OK', message: null },
    ],
  }));
  const migrated = new AutomationStore(dir);
  assert.equal(migrated.notifications().length, 1);
  assert.equal(migrated.notifications()[0].message, 'Hola');
  assert.equal(migrated.notifications()[0].read, true);
  assert.equal(migrated.unreadCount(), 0);
  assert.equal(migrated.history().length, 2);
  // Regla notify crea notificación no leída; marcar leída y todas.
  const notes = [];
  const store = new AutomationStore(tmp(), { executors: { notify: (n) => notes.push(n) } });
  const { rule } = store.addRule({
    name: 'Aviso', trigger: { type: 'schedule', cron: '0 9 * * *' },
    action: { type: 'notify', message: 'Buen día' }, cooldownSec: 0,
  });
  await store.fire(rule, 'test', {}, { force: true });
  await store.fire(rule, 'test', {}, { force: true });
  assert.equal(store.unreadCount(), 2);
  assert.equal(notes[0].read, false);
  assert.ok(notes[0].id);
  const [latest] = store.notifications();
  assert.equal(store.markNotificationRead(latest.id), true);
  assert.equal(store.unreadCount(), 1);
  assert.equal(store.markNotificationRead('no-existe'), false);
  assert.equal(store.markAllNotificationsRead(), 1);
  assert.equal(store.unreadCount(), 0);
  assert.equal(store.history().filter((h) => h.kind === 'notify').length, 2);
  // API completa.
  const { agent, call, close } = await startAgent();
  try {
    const created = agent.automation.addRule({
      name: 'API', trigger: { type: 'webhook' },
      action: { type: 'notify', message: 'Llegó' }, cooldownSec: 0,
    });
    await agent.automation.fire(created.rule, 'test', {}, { force: true });
    let r = await call('/api/automation/notifications');
    assert.equal(r.body.unread, 1);
    assert.equal(r.body.notifications[0].message, 'Llegó');
    assert.equal(r.body.notifications[0].read, false);
    r = await call('/api/automation/notifications/read', {
      method: 'POST', body: JSON.stringify({ id: r.body.notifications[0].id }),
    });
    assert.deepEqual([r.body.ok, r.body.unread], [true, 0]);
    r = await call('/api/automation/notifications/read', {
      method: 'POST', body: JSON.stringify({ id: 'no-existe' }),
    });
    assert.equal(r.status, 404);
    await agent.automation.fire(created.rule, 'test', {}, { force: true });
    r = await call('/api/automation/notifications/read-all', { method: 'POST', body: '{}' });
    assert.deepEqual([r.body.ok, r.body.unread], [true, 0]);
  } finally { close(); }
});

test('semver y actualización: comparación, sin releases, sin red, caché', async () => {
  assert.equal(VERSION, '0.27.3');
  assert.deepEqual(parseSemver('v1.2.3'), { major: 1, minor: 2, patch: 3, prerelease: [] });
  assert.equal(parseSemver('basura'), null);
  assert.equal(compareSemver('0.10.0', '0.9.0'), 1);
  assert.equal(compareSemver('v0.9.0', '0.9.0'), 0);
  assert.equal(compareSemver('0.8.9', '0.9.0'), -1);
  assert.equal(compareSemver('1.0.0', '1.0.0-rc.1'), 1);
  assert.equal(compareSemver('1.0.0-rc.2', '1.0.0-rc.10'), -1);
  assert.equal(compareSemver('x', '1.0.0'), null);
  const evaluated = evaluateRelease('0.9.0',
    { tag_name: 'v0.10.0', html_url: 'https://example.test/release' });
  assert.deepEqual(
    [evaluated.latest, evaluated.updateAvailable, evaluated.url],
    ['0.10.0', true, 'https://github.com/jm181987/deck_knj/releases']);
  // Sin releases (404) y sin red: honesto, nunca rompe.
  let calls = 0;
  const noReleases = new UpdateChecker({
    current: '0.9.0',
    fetchImpl: async () => { calls += 1; return { status: 404, ok: false }; },
  });
  let r = await noReleases.check();
  assert.deepEqual([r.ok, r.latest, r.updateAvailable], [true, null, false]);
  assert.match(r.error, /releases/);
  assert.ok(r.instructions.length > 10);
  const offline = new UpdateChecker({
    current: '0.9.0',
    fetchImpl: async () => { throw new Error('sin red'); },
  });
  r = await offline.check();
  assert.deepEqual([r.ok, r.latest, r.updateAvailable], [true, null, false]);
  assert.ok(r.error);
  // Caché: la segunda consulta no vuelve a la red.
  const cached = new UpdateChecker({
    current: '0.9.0',
    fetchImpl: async () => {
      calls += 1;
      return { status: 200, ok: true,
        json: async () => ({ tag_name: 'v0.9.0', html_url: 'https://example.test/r' }) };
    },
  });
  const before = calls;
  await cached.check();
  r = await cached.check();
  assert.equal(calls, before + 1);
  assert.equal(r.updateAvailable, false);
  // API con fetch inyectado.
  const { call, close } = await startAgent({
    updateFetch: async () => ({ status: 200, ok: true,
      json: async () => ({ tag_name: 'v1.0.0', html_url: 'https://example.test/v1' }) }),
  });
  try {
    const res = await call('/api/update');
    assert.equal(res.body.current, '0.27.3');
    assert.equal(res.body.latest, '1.0.0');
    assert.equal(res.body.updateAvailable, true);
  } finally { close(); }
});

test('procesos: público 403, sin confirm 400, allowlist y comando fijo', async () => {
  const execCalls = [];
  const execImpl = async (cmd, args) => { execCalls.push([cmd, args]); return { ok: true, stdout: '' }; };
  const config = { processControl: { allowNames: ['Chrome', 'notepad.exe'] } };
  const opts = { local: true, config, platform: 'linux', execImpl,
    nameResolver: async (pid) => (pid === 4242 ? 'chrome' : 'otro') };
  let r = await controlProcess({ pid: 4242, action: 'terminate', confirm: true },
    { ...opts, local: false });
  assert.equal(r.status, 403);
  assert.match(r.error, /agente local/);
  r = await controlProcess({ pid: 4242, action: 'terminate' }, opts);
  assert.equal(r.status, 400);
  r = await controlProcess({ pid: 1, action: 'kill', confirm: true }, opts);
  assert.equal(r.status, 400);
  r = await controlProcess({ pid: process.pid, action: 'kill', confirm: true }, opts);
  assert.equal(r.status, 403);
  r = await controlProcess({ pid: 9999, action: 'kill', confirm: true }, opts);
  assert.equal(r.status, 403); // fuera de allowlist
  assert.match(r.error, /allowlist/);
  r = await controlProcess({ pid: 4242, action: 'terminate', confirm: true }, opts);
  assert.equal(r.ok, true);
  assert.deepEqual(execCalls.at(-1), ['kill', ['-TERM', '4242']]);
  r = await controlProcess({ pid: 4242, action: 'suspend', confirm: true }, opts);
  assert.deepEqual(execCalls.at(-1), ['kill', ['-STOP', '4242']]);
  // Windows: taskkill fijo; suspender no existe y se dice.
  const win = { ...opts, platform: 'win32',
    nameResolver: async () => 'notepad.exe' };
  r = await controlProcess({ pid: 4242, action: 'kill', confirm: true }, win);
  assert.equal(r.ok, true);
  assert.deepEqual(execCalls.at(-1), ['taskkill', ['/PID', '4242', '/F']]);
  r = await controlProcess({ pid: 4242, action: 'suspend', confirm: true }, win);
  assert.equal(r.ok, false);
  assert.match(r.error, /Windows/);
});

test('teclas: conjunto cerrado, combos del dueño, comandos por SO', async () => {
  assert.deepEqual(validateKeys(['ctrl', 'shift', 'S']), { ok: true, keys: ['ctrl', 'shift', 's'] });
  assert.equal(validateKeys(['ctrl', 'rm -rf']).ok, false);
  assert.equal(validateKeys(['ctrl', 'alt']).ok, false); // solo modificadores
  assert.equal(validateKeys(['ctrl', 'ctrl', 'a']).ok, false);
  const combos = sanitizeKeyCombos({ keyCombos: [
    { id: 'captura', label: 'Captura', keys: ['ctrl', 'shift', 's'] },
    { id: 'malo', label: 'Malo', keys: ['ctrl', 'shell'] },
    { id: 'captura', label: 'Duplicado', keys: ['alt', 'f4'] },
  ] });
  assert.deepEqual(combos.map((c) => c.id), ['captura']);
  assert.deepEqual(keysCommand(['ctrl', 'shift', 's'], 'linux'),
    { cmd: 'xdotool', args: ['key', '--clearmodifiers', 'ctrl+shift+s'] });
  assert.match(keysCommand(['meta', 'space'], 'darwin').args[1], /key code 49/);
  assert.match(keysCommand(['ctrl', 'c'], 'win32').args[2], /SendWait\('\^c'\)/);
  assert.ok(keysCommand(['meta', 'c'], 'win32').error);
  const execCalls = [];
  const execImpl = async (cmd, args) => { execCalls.push([cmd, args]); return { ok: true }; };
  const config = { keyCombos: [{ id: 'captura', label: 'Captura', keys: ['ctrl', 'shift', 's'] }] };
  let r = await sendKeyCombo({ comboId: 'captura' },
    { local: false, config, platform: 'linux', execImpl });
  assert.equal(r.status, 403);
  r = await sendKeyCombo({ comboId: 'no-existe' },
    { local: true, config, platform: 'linux', execImpl });
  assert.equal(r.status, 404);
  r = await sendKeyCombo({ comboId: 'captura' },
    { local: true, config, platform: 'linux', execImpl });
  assert.equal(r.ok, true);
  assert.equal(execCalls.at(-1)[0], 'xdotool');
  // Herramienta ausente: error honesto.
  r = await sendKeyCombo({ comboId: 'captura' }, {
    local: true, config, platform: 'linux',
    execImpl: async () => ({ ok: false, code: 'ENOENT', error: 'spawn xdotool ENOENT' }),
  });
  assert.match(r.error, /Falta la herramienta xdotool/);
});

test('control por API: público rechaza, local ejecuta con allowlist', async () => {
  const pub = await startAgent({ publicMode: true, adminToken: 'admin-secreto' });
  try {
    let r = await pub.call('/api/process/control', {
      token: 'admin-secreto', method: 'POST',
      body: JSON.stringify({ pid: 4242, action: 'kill', confirm: true }),
    });
    assert.equal(r.status, 403);
    assert.match(r.body.error, /agente local/);
    r = await pub.call('/api/keys', {
      token: 'admin-secreto', method: 'POST',
      body: JSON.stringify({ comboId: 'captura' }),
    });
    assert.equal(r.status, 403);
    r = await pub.call('/api/control/config', { token: 'admin-secreto' });
    assert.equal(r.body.processControl.enabled, false);
  } finally { pub.close(); }

  const execCalls = [];
  const local = await startAgent({
    controlPlatform: 'linux',
    controlExec: async (cmd, args) => { execCalls.push([cmd, args]); return { ok: true, stdout: '' }; },
    processName: async (pid) => (pid === 4242 ? 'chrome' : 'otro'),
  });
  try {
    local.agent.store.config.processControl = { allowNames: ['chrome'] };
    local.agent.store.config.keyCombos = [
      { id: 'captura', label: 'Captura', keys: ['ctrl', 'shift', 's'] },
    ];
    let r = await local.call('/api/control/config');
    assert.equal(r.body.processControl.enabled, true);
    assert.deepEqual(r.body.processControl.allowNames, ['chrome']);
    assert.deepEqual(r.body.combos.map((c) => c.id), ['captura']);
    r = await local.call('/api/process/control', {
      method: 'POST',
      body: JSON.stringify({ pid: 4242, action: 'terminate', confirm: true }),
    });
    assert.equal(r.body.ok, true);
    assert.deepEqual(execCalls.at(-1), ['kill', ['-TERM', '4242']]);
    r = await local.call('/api/process/control', {
      method: 'POST',
      body: JSON.stringify({ pid: 777, action: 'kill', confirm: true }),
    });
    assert.equal(r.status, 403);
    r = await local.call('/api/keys', {
      method: 'POST', body: JSON.stringify({ comboId: 'captura' }),
    });
    assert.equal(r.body.ok, true);
    assert.equal(execCalls.at(-1)[0], 'xdotool');
  } finally { local.close(); }
});

test('ping externo: privados y puertos bloqueados, DNS+TCP con inyección', async () => {
  for (const host of ['localhost', '192.168.1.1', '10.0.0.5', '172.16.0.1',
    '127.0.0.1', 'casa.local', 'https://ejemplo.com', 'sinpunto']) {
    assert.equal(validatePingTarget(host, 443).ok, false, host);
  }
  assert.equal(validatePingTarget('ejemplo.com', 22).ok, false);
  assert.deepEqual(validatePingTarget('Ejemplo.COM', undefined),
    { ok: true, host: 'ejemplo.com', port: 443 });
  // DNS que resuelve a privado: bloqueado aunque el nombre parezca público.
  let r = await pingHost('ejemplo.com', 443, {
    lookupImpl: async () => ({ address: '192.168.1.10' }),
    connectImpl: async () => {},
  });
  assert.equal(r.status, 400);
  assert.match(r.error, /privada/);
  // Camino feliz inyectado.
  r = await pingHost('ejemplo.com', 443, {
    lookupImpl: async () => ({ address: '93.184.216.34' }),
    connectImpl: async () => {},
  });
  assert.equal(r.ok, true);
  assert.equal(r.address, '93.184.216.34');
  assert.ok(r.ms >= 0);
  // Conexión rechazada: ok false honesto, sin explotar.
  r = await pingHost('ejemplo.com', 80, {
    lookupImpl: async () => ({ address: '93.184.216.34' }),
    connectImpl: async () => { const e = new Error('refused'); e.code = 'ECONNREFUSED'; throw e; },
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /rechazó/);
  // API.
  const { call, close } = await startAgent({
    pingLookup: async () => ({ address: '93.184.216.34' }),
    pingConnect: async () => {},
  });
  try {
    let res = await call('/api/ping?host=192.168.1.1');
    assert.equal(res.status, 400);
    res = await call('/api/ping?host=ejemplo.com&port=443');
    assert.equal(res.body.ok, true);
    assert.equal(res.body.host, 'ejemplo.com');
    res = await call('/api/ping?host=ejemplo.com&port=22');
    assert.equal(res.status, 400);
  } finally { close(); }
});

test('stats: procesos individuales con pid (ps y tasklist)', () => {
  const ps = parsePsProcesses([
    '  PID %CPU %MEM COMMAND',
    ' 4242 12.5 3.1 /usr/bin/chrome',
    '  777 1.0 0.5 node',
  ].join('\n'));
  assert.deepEqual(ps[0], { pid: 4242, name: 'chrome', cpu: 12.5, memPercent: 3.1 });
  const tasklist = parseTasklist([
    '"chrome.exe","4242","Console","1","250,000 K"',
    '"chrome.exe","4243","Console","1","100,000 K"',
    '"notepad.exe","555","Console","1","10,000 K"',
  ].join('\n'));
  assert.equal(tasklist.length, 3); // individual, no agrupado
  assert.deepEqual(tasklist.map((p) => p.pid), [4242, 4243, 555]);
});

test('plantillas v0.9: 36 completas y válidas contra el registro', () => {
  assert.equal(Object.keys(TEMPLATES).length, 41);
  assert.equal(TEMPLATE_META.length, 41);
  const usedTypes = new Set();
  for (const meta of TEMPLATE_META) {
    assert.ok(TEMPLATES[meta.id], `meta sin plantilla ${meta.id}`);
    const page = TEMPLATES[meta.id]();
    assert.equal(page.name, meta.name, meta.id);
    assert.ok(page.widgets.length >= 2, `${meta.id} demasiado vacía`);
    assert.deepEqual(validateConfig({ pages: [page] }), [], `${meta.id} inválida`);
    for (const w of page.widgets) {
      usedTypes.add(w.type);
      for (const item of w.props?.items || []) usedTypes.add(item.type);
    }
  }
  for (const type of ['smart-stack', 'radio', 'now-playing', 'external-ping',
    'github-ci', 'github-reviews', 'prayer-times', 'notification-center',
    'process-control', 'key-combo', 'history-chart']) {
    assert.ok(usedTypes.has(type), `ninguna plantilla usa ${type}`);
  }
});
