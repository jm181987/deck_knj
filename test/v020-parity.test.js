// v0.20.0: cierre de huecos de paridad viables en código.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent } from '../src/agent.js';
import { activeWindow, matchActivePage, parseActiveWindow,
  sanitizeActivePage } from '../src/active-window.js';
import { Slack, loadSlackConfig } from '../src/slack.js';
import { validateAddonManifest, loadAddons, addonWidgetDefs } from '../src/addons.js';
import { quotaForecast } from '../src/ai.js';
import { localAiDirs, localAiSessions } from '../src/local-ai.js';
import { parsePactlSinkInputs, audioCommands, audioAction } from '../src/audio.js';
import { controlProcess, PROCESS_ACTIONS } from '../src/control.js';
import { HomeAssistant } from '../src/homeassistant.js';
import { parseThermalZones } from '../src/stats.js';
import { WIDGETS, isValidWidget } from '../src/widgets.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'deck-v020-'));

test('v0.20 ventana activa: parseo, reglas y error honesto Wayland', async () => {
  assert.deepEqual(parseActiveWindow('win32', '{"app":"Code","title":"deck - VS Code","pid":42}'),
    { app: 'Code', title: 'deck - VS Code', pid: 42 });
  assert.deepEqual(parseActiveWindow('linux', 'OBS Studio\n1234'),
    { app: '', title: 'OBS Studio', pid: 1234 });
  assert.deepEqual(parseActiveWindow('darwin', 'OBS\nEscena principal'),
    { app: 'OBS', title: 'Escena principal', pid: null });
  const pages = [{ name: 'Inicio' }, { name: 'Streaming' }, { name: 'Trabajo' }];
  assert.equal(matchActivePage({ app: 'obs64', title: 'OBS Studio' },
    [{ match: 'obs', page: 'Streaming' }], pages).pageIndex, 1);
  assert.equal(matchActivePage({ app: 'Code', title: '' },
    [{ match: 'code', page: 2 }], pages).pageIndex, 2);
  assert.equal(matchActivePage({ app: 'Chrome', title: '' },
    [{ match: 'obs', page: 'Streaming' }], pages), null);
  assert.deepEqual(sanitizeActivePage({ enabled: true,
    rules: [{ match: ' OBS ', page: 'Streaming' }, { match: '', page: 'X' }] }),
    { enabled: true, rules: [{ match: 'OBS', page: 'Streaming' }] });
  const wayland = await activeWindow({ local: true, platform: 'linux',
    env: { XDG_SESSION_TYPE: 'wayland' },
    execImpl: async () => { throw new Error('no debe llamar'); } });
  assert.equal(wayland.ok, false);
  assert.match(wayland.error, /Wayland/);
  const mock = await activeWindow({ local: true, platform: 'linux',
    env: { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' },
    execImpl: async (cmd, args) => {
      assert.equal(cmd, 'xdotool');
      assert.deepEqual(args, ['getactivewindow', 'getwindowname', 'getwindowpid']);
      return { ok: true, stdout: 'OBS Studio\n99\n' };
    } });
  assert.equal(mock.ok, true);
  assert.equal(mock.title, 'OBS Studio');
});

test('v0.20 Slack: sin token honesto, con token mock menciones y envío', async () => {
  assert.equal(loadSlackConfig({}), null);
  const off = new Slack(null);
  assert.equal(off.status().configured, false);
  assert.match((await off.summary()).error, /DECK_SLACK_TOKEN/);
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push([url, opts]);
    const json = (data) => ({ ok: true, status: 200, json: async () => data });
    if (url.includes('auth.test')) {
      return json({ ok: true, team: 'KNJ', user: 'jorge', user_id: 'U1' });
    }
    if (url.includes('conversations.history')) {
      return json({ ok: true, messages: [
        { user: 'U2', text: 'hola <@U1> mirá esto', ts: '1767000000' },
        { user: 'U3', text: 'sin mención', ts: '1767000100' },
      ] });
    }
    if (url.includes('chat.postMessage')) return json({ ok: true, ts: '1.2' });
    return json({ ok: false, error: 'unknown' });
  };
  const slack = new Slack(loadSlackConfig({
    DECK_SLACK_TOKEN: 'xoxb-test', DECK_SLACK_CHANNEL: 'C123' }),
    { fetchImpl });
  const summary = await slack.summary();
  assert.equal(summary.ok, true);
  assert.equal(summary.mentions, 1);
  assert.equal(summary.messages.length, 2);
  assert.ok(!JSON.stringify(summary).includes('xoxb-test'));
  const sent = await slack.send('hola equipo');
  assert.equal(sent.ok, true);
  assert.equal(calls.at(-1)[1].headers.Authorization, 'Bearer xoxb-test');
});

test('v0.20 add-ons: manifiesto seguro, código rechazado, registro', () => {
  const good = validateAddonManifest({
    id: 'mi-negocio', name: 'Mi negocio', version: '1.0.0',
    widgets: [
      { id: 'tienda', name: 'Tienda', type: 'link', url: 'https://example.com' },
      { id: 'ventas', name: 'Ventas', type: 'value', webhookKey: 'ventas-hoy' },
      { id: 'aviso', name: 'Aviso', type: 'text', text: 'Hola' },
    ],
  });
  assert.equal(good.ok, true);
  const evil = validateAddonManifest({
    id: 'malo', name: 'Malo',
    widgets: [{ id: 'x1', name: 'X', type: 'text', text: 'hola',
      script: 'alert(1)' }],
  });
  assert.equal(evil.ok, false);
  assert.match(evil.errors.join(' '), /código/);
  const httpLink = validateAddonManifest({
    id: 'inseguro', name: 'Inseguro',
    widgets: [{ id: 'l1', name: 'L', type: 'link', url: 'http://example.com' }],
  });
  assert.equal(httpLink.ok, false);
  const dir = tmp();
  mkdirSync(join(dir, 'addons'));
  writeFileSync(join(dir, 'addons', 'mi-negocio.json'), JSON.stringify({
    id: 'mi-negocio', name: 'Mi negocio',
    widgets: [{ id: 'tienda', name: 'Tienda', type: 'link',
      url: 'https://example.com' }],
  }));
  writeFileSync(join(dir, 'addons', 'roto.json'), '{no json');
  const loaded = loadAddons(dir);
  assert.equal(loaded.addons.length, 1);
  assert.equal(loaded.errors.length, 1);
  const defs = addonWidgetDefs(loaded.addons);
  assert.equal(defs[0].id, 'addon:mi-negocio:tienda');
  assert.equal(isValidWidget({ id: 'w1', type: 'addon:mi-negocio:tienda',
    span: '1x1', props: {} }), true);
  assert.equal(isValidWidget({ id: 'w1', type: 'addon:../etc:x',
    span: '1x1', props: {} }), false);
});

test('v0.20 HA dashboard, cuota pronóstico, sesiones OpenCode/Cursor', async () => {
  const ha = new HomeAssistant({ url: 'http://ha.local:8123', host: 'ha.local:8123', token: 't' }, {
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ([
      { entity_id: 'light.salon', state: 'on', attributes: { friendly_name: 'Salón' } },
      { entity_id: 'light.cocina', state: 'off', attributes: {} },
      { entity_id: 'switch.tv', state: 'on', attributes: {} },
      { entity_id: 'climate.casa', state: 'heat',
        attributes: { current_temperature: 21, temperature: 23 } },
      { entity_id: 'sensor.temp', state: 'unavailable', attributes: {} },
    ]) }),
  });
  const dash = await ha.dashboard();
  assert.equal(dash.total, 5);
  assert.equal(dash.on, 2);
  assert.equal(dash.unavailable, 1);
  assert.equal(dash.lightsOn[0].name, 'Salón');
  assert.equal(dash.climate[0].currentTemperature, 21);

  const forecast = quotaForecast(
    [{ date: '2026-12-01' }, { date: '2026-12-02' }],
    { tokenLimit: 100000, usedTokens: 30000, usedRequests: 60,
      now: new Date(2026, 11, 10) });
  assert.equal(forecast.dailyTokens, 3000);
  assert.equal(forecast.projectedTokens, 93000);
  assert.equal(forecast.daysToTokenLimit, 24);
  assert.match(forecast.resetAt, /2027-01-01/);
  assert.equal(forecast.enoughData, true);

  const dirs = localAiDirs({}, '/home/test');
  assert.deepEqual(dirs.map((d) => d.id),
    ['claude-code', 'codex', 'opencode', 'cursor']);
  const home = tmp();
  mkdirSync(join(home, '.cursor', 'projects', 'p1'), { recursive: true });
  writeFileSync(join(home, '.cursor', 'projects', 'p1', 'chat.jsonl'), '{}');
  mkdirSync(join(home, '.local', 'share', 'opencode', 'storage', 'session'),
    { recursive: true });
  writeFileSync(join(home, '.local', 'share', 'opencode', 'storage',
    'session', 'ses1.json'), '{}');
  const sessions = localAiSessions({ env: {}, home, local: true });
  assert.equal(sessions.tools.find((t) => t.id === 'cursor').count, 1);
  assert.equal(sessions.tools.find((t) => t.id === 'opencode').count, 1);
});

test('v0.20 audio Linux por app, prioridad de procesos, sensores', async () => {
  const apps = parsePactlSinkInputs([
    'Sink Input #42',
    '\tVolume: front-left: 32768 /  50% / -18.06 dB',
    '\tMute: no',
    '\tProperties:',
    '\t\tapplication.name = "Firefox"',
    'Sink Input #43',
    '\tVolume: front-left: 65536 / 100% / 0.00 dB',
    '\tMute: yes',
    '\t\tapplication.process.binary = "spotify"',
  ].join('\n'));
  assert.deepEqual(apps, [
    { pid: 42, name: 'Firefox', volume: 50, muted: false },
    { pid: 43, name: 'spotify', volume: 100, muted: true },
  ]);
  assert.deepEqual(audioCommands('linux', 'app-vol-set', 30, 42),
    [['pactl', ['set-sink-input-volume', '42', '30%']]]);
  const mac = await audioAction({ action: 'app-vol-set', pid: 1, value: 10 },
    { local: true, platform: 'darwin' });
  assert.equal(mac.ok, false);
  assert.match(mac.error, /macOS no expone/);
  assert.ok(PROCESS_ACTIONS.includes('priority-high'));
  const calls = [];
  const prio = await controlProcess(
    { pid: 123, action: 'priority-low', confirm: true },
    { local: true, platform: 'linux',
      config: { processControl: { allowNames: ['chrome'] } },
      nameResolver: async () => 'chrome',
      execImpl: async (cmd, args) => { calls.push([cmd, args]); return { ok: true, stdout: '' }; } });
  assert.equal(prio.ok, true);
  assert.deepEqual(calls, [['renice', ['-n', '10', '-p', '123']]]);
  assert.deepEqual(parseThermalZones([
    { label: 'cpu', tempC: 55.4 }, { label: 'malo', tempC: 999 },
  ]), [{ label: 'cpu', tempC: 55 }]);
});

test('v0.20 demo pública sin datos reales y endpoints nuevos', async () => {
  const agent = createAgent({ dataDir: tmp(), env: { DECK_DEMO: '1' } });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  try {
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.demo, true);
    const stats = await (await fetch(`${base}/api/stats`)).json();
    assert.equal(stats.demo, true);
    assert.equal(stats.stats.system.hostname, 'demo');
    const action = await fetch(`${base}/api/actions/abrir-knj`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: '{}' });
    assert.equal(action.status, 403);
    const slack = await (await fetch(`${base}/api/slack/status`)).json();
    assert.equal(slack.configured, false);
    const addons = await (await fetch(`${base}/api/addons`)).json();
    assert.equal(addons.ok, true);
    const active = await (await fetch(`${base}/api/active-page`)).json();
    assert.equal(active.activePage.enabled, false);
    const saved = await (await fetch(`${base}/api/active-page`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true,
        rules: [{ match: 'OBS', page: 'Control' }] }),
    })).json();
    assert.equal(saved.activePage.rules[0].match, 'OBS');
    const widgets = await (await fetch(`${base}/api/widgets`)).json();
    assert.ok(widgets.widgets.some((w) => w.id === 'slack-mentions'));
    assert.ok(widgets.widgets.some((w) => w.id === 'sensors-detail'));
  } finally {
    await new Promise((r) => agent.server.close(r));
  }
});

test('v0.20 empaquetado e iOS presentes y honestos', () => {
  for (const file of [
    'scripts/package-linux-deb.sh', 'scripts/package-linux-rpm.sh',
    'scripts/tray-linux.py', 'scripts/menubar-macos.swift',
    'scripts/build-macos-menubar.sh', 'ios/DeckKNJ/DeckKNJApp.swift',
    'ios/DeckKNJ/Info.plist', 'ios/DeckKNJ.xcodeproj/project.pbxproj',
    'ios/README.md', 'docs/ADDONS.md',
  ]) {
    assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);
  }
  const iosReadme = readFileSync(new URL('../ios/README.md', import.meta.url), 'utf8');
  assert.match(iosReadme, /no fue compilado/);
  assert.equal(WIDGETS.length, 183);
});
