// v0.17.0: catálogo 105 -> 170 widgets reales.
// Monta los 65 nuevos con DOM/API mock, prueba persistencia local,
// funciones puras, parsers de stats y OBS transición/fuentes/stats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WIDGETS, WIDGET_IDS } from '../src/widgets.js';
import { TEMPLATES, TEMPLATE_META, validateConfig, defaultConfig } from '../src/config.js';
import {
  RENDERERS, compassPoint, parseDateOnly, daysBetweenDates, exactAge,
  moonPhase, sunTimes, periodProgress, bmiValue, textToMorse, morseToText,
  textStats, transformText, estimateTokens, systemHealth, decodeEntities,
} from '../public/js/widgets.js';
import { WIDGET_I18N, TEMPLATE_I18N, PROP_LABEL_I18N } from '../public/js/i18n-widgets.js';
import {
  parseMounts, parseWho, parseQueryUser, parseServices,
  parseListeningPorts, parseHwmonFans, collectStats,
} from '../src/stats.js';
import { ObsClient } from '../src/obs.js';

const NEW_IDS = [
  'compass', 'bubble-level', 'gps-speed', 'gps-altitude', 'coordinates',
  'network-quality', 'device-capabilities', 'input-devices',
  'network-interfaces', 'disk-detail', 'agent-process', 'logged-users',
  'services-status', 'listening-ports', 'fan-speed', 'system-health',
  'sun-times', 'moon-phase', 'day-progress', 'week-progress', 'month-progress',
  'age-calculator', 'date-difference', 'workweek',
  'shopping-list', 'expenses-today', 'water-intake', 'steps-manual', 'bmi',
  'breathing', 'meditation-timer', 'decision-wheel', 'name-generator',
  'morse-code', 'text-transform', 'json-formatter',
  'weather-hourly', 'air-quality', 'earthquakes', 'holidays', 'public-ip',
  'dns-lookup', 'domain-rdap', 'certificate-expiry', 'currency-converter',
  'crypto-market', 'market-index', 'trivia',
  'volume-presets', 'text-snippets', 'panel-clipboard', 'do-not-disturb',
  'quick-timers', 'ai-prompt-library', 'ai-token-estimator',
  'mqtt-toggle', 'ha-dashboard', 'webhook-values', 'rules-overview',
  'obs-status', 'obs-transition', 'obs-source-mute', 'obs-stats',
  'knj-sites-health', 'knj-release',
];

// --- DOM mínimo: parsea botones/inputs del innerHTML para poder tocarlos ---
class FakeEl {
  constructor(tag = 'div', attrs = '') {
    this.tagName = tag.toUpperCase();
    this.attrs = attrs;
    this.dataset = {};
    this.style = {};
    this.listeners = {};
    this.children = [];
    this._html = '';
    this.value = '';
    this.checked = /\bchecked\b/.test(attrs);
    this.className = (attrs.match(/class="([^"]*)"/) || [])[1] || '';
    const value = attrs.match(/\bvalue="([^"]*)"/);
    if (value) this.value = value[1];
    for (const m of attrs.matchAll(/data-([a-z-]+)(?:="([^"]*)")?/g)) {
      const key = m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      this.dataset[key] = m[2] ?? '';
    }
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  }
  set innerHTML(html) {
    this._html = String(html);
    this.children = [];
    for (const m of this._html.matchAll(/<(button|input|select|textarea)([^>]*)>([^<]*)/g)) {
      const child = new FakeEl(m[1], m[2]);
      if (m[1] === 'textarea') child.value = m[3] || '';
      child.textContent = m[3] || '';
      this.children.push(child);
    }
  }
  get innerHTML() { return this._html; }
  matches(selector) {
    const last = selector.trim().split(/\s+/).pop();
    const attr = last.match(/^\[([a-z-]+)(?:="([^"]*)")?\]$/);
    if (attr) {
      const key = attr[1].replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      return attr[1].startsWith('data-')
        ? (attr[2] == null ? key in this.dataset : this.dataset[key] === attr[2])
        : this.attrs.includes(attr[1]);
    }
    const [tag, cls] = last.split('.');
    if (tag && this.tagName !== tag.toUpperCase()) return false;
    if (cls && !this.className.split(/\s+/).includes(cls)) return false;
    if (!tag && !cls) return false;
    // input[type=checkbox] y similares
    const type = last.match(/\[type=([a-z]+)\]/);
    if (type && !this.attrs.includes(`type="${type[1]}"`)) return false;
    return true;
  }
  querySelectorAll(selector) {
    return this.children.filter((child) => child.matches(selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || new FakeEl('div');
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener() {}
  dispatch(type) { for (const fn of this.listeners[type] || []) fn({ target: this }); }
  async click() {
    if (this.onclick) await this.onclick({ target: this, stopPropagation() {} });
    this.dispatch('click');
  }
  focus() {}
  setSelectionRange() {}
  appendChild(child) { this.children.push(child); return child; }
  remove() {}
}

const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => storage.has(k) ? storage.get(k) : null,
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    onLine: true, language: 'es-UY', hardwareConcurrency: 8, deviceMemory: 8,
    maxTouchPoints: 5, platform: 'TestPhone',
    connection: { type: 'wifi', effectiveType: '4g', downlink: 25, rtt: 40, saveData: false },
    geolocation: {
      watchPosition(ok) {
        ok({ coords: { latitude: -30.9053, longitude: -55.5508, accuracy: 8,
          altitude: 212, altitudeAccuracy: 4, speed: 10, heading: 90 }, timestamp: Date.now() });
        return 1;
      },
      clearWatch() {},
      getCurrentPosition(ok) { this.watchPosition(ok); },
    },
    mediaDevices: {
      enumerateDevices: async () => [
        { kind: 'videoinput', label: '' }, { kind: 'audioinput', label: '' },
        { kind: 'audiooutput', label: '' },
      ],
      getUserMedia: async () => { throw new Error('sin permiso en test'); },
    },
    clipboard: { readText: async () => 'texto pegado', writeText: async () => {} },
    share: async () => {}, vibrate: () => true,
    getBattery: async () => ({ level: 0.8, charging: true, dischargingTime: Infinity }),
    storage: { estimate: async () => ({ usage: 1000, quota: 10000 }) },
    wakeLock: { request: async () => ({ release: async () => {} }) },
  },
});
globalThis.document = {
  documentElement: { requestFullscreen: async () => {} },
  createElement: (tag) => new FakeEl(tag),
  fullscreenElement: null,
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.DeviceOrientationEvent = class {};
globalThis.fetch = async () => ({ ok: true });

const stats = {
  cpu: { percent: 20, cores: 8, model: 'CPU Test' },
  ram: { total: 16e9, free: 8e9, usedPercent: 50 },
  disk: { path: '/', total: 500e9, free: 200e9, usedPercent: 60 },
  network: { addresses: [{ name: 'eth0', address: '192.168.1.10' }], rxRate: 1000, txRate: 500 },
  temperature: { celsius: 55 },
  system: { hostname: 'pc-test', platform: 'linux', release: '6', arch: 'x64', uptimeSec: 3600, load: [0.5, 0.4, 0.3] },
  processes: [{ name: 'node', pid: 123, cpu: 5, mem: 100e6 }],
  gpu: null, pcBattery: { percent: 80, charging: true },
  extras: {
    interfaces: [{ name: 'eth0', family: 'IPv4', address: '192.168.1.10', internal: false }],
    disks: [{ path: '/', total: 500e9, free: 200e9, usedPercent: 60 }],
    agent: { pid: 123, node: 'v22.0.0', uptimeSec: 600, rss: 80e6, heapUsed: 30e6 },
    users: [{ name: 'jorge', tty: 'tty1' }],
    services: { count: 42, names: ['ssh', 'cron'] },
    ports: [{ protocol: 'TCP', address: '0.0.0.0', port: 8766, process: 'node' }],
    fans: [{ label: 'CPU Fan', rpm: 1200 }],
  },
};
const obsState = { ok: true, configured: true, connected: true, currentScene: 'Principal',
  scenes: ['Principal', 'Cámara'], recording: false, streaming: true,
  recordTimecode: null, streamTimecode: '00:10:00',
  mics: [{ name: 'Mic', muted: false }],
  sources: [{ name: 'Mic', kind: 'wasapi_input_capture', muted: false },
    { name: 'Desktop Audio', kind: 'wasapi_output_capture', muted: true }],
  transitions: ['Fade', 'Cut'], currentTransition: 'Fade',
  stats: { cpuUsage: 3.2, memoryUsage: 512, activeFps: 60,
    averageFrameRenderTime: 4.5, renderSkippedFrames: 2, outputSkippedFrames: 1 } };

function proxyBody(url) {
  const now = new Date();
  const isoHour = (add) => new Date(now.getTime() + add * 3600000).toISOString().slice(0, 16);
  if (url.includes('api.open-meteo.com')) return JSON.stringify({ timezone: 'America/Montevideo',
    hourly: { time: [isoHour(0), isoHour(1), isoHour(2)],
      temperature_2m: [24, 25, 26], precipitation_probability: [10, 20, 30], weather_code: [1, 1, 2] } });
  if (url.includes('air-quality-api')) return JSON.stringify({ current:
    { european_aqi: 32, pm2_5: 8, pm10: 14 } });
  if (url.includes('earthquake.usgs.gov')) return JSON.stringify({ features: [{
    properties: { mag: 4.8, place: 'Cerca de Rivera', time: Date.now() },
    geometry: { coordinates: [-55.4, -30.8, 12] } }] });
  if (url.includes('date.nager.at')) return JSON.stringify([
    { date: '2027-01-01', localName: 'Año Nuevo', name: "New Year's Day" }]);
  if (url.includes('api.ipify.org')) return JSON.stringify({ ip: '203.0.113.7' });
  if (url.includes('dns.google')) return JSON.stringify({ Answer: [
    { name: 'knjpro.site.', type: 1, TTL: 300, data: '203.0.113.10' }] });
  if (url.includes('rdap.org')) return JSON.stringify({ status: ['active'], events: [
    { eventAction: 'registration', eventDate: '2024-01-01T00:00:00Z' },
    { eventAction: 'expiration', eventDate: '2027-01-01T00:00:00Z' }] });
  if (url.includes('crt.sh')) return JSON.stringify([{ not_before: '2026-01-01T00:00:00',
    not_after: '2027-06-01T00:00:00', issuer_name: 'Test CA' }]);
  if (url.includes('open.er-api.com')) return JSON.stringify({ rates: { UYU: 40, BRL: 5 } });
  if (url.includes('api.coingecko.com')) return JSON.stringify([
    { symbol: 'btc', name: 'Bitcoin', current_price: 100000, price_change_percentage_24h: 2.5 },
    { symbol: 'eth', name: 'Ethereum', current_price: 3000, price_change_percentage_24h: -1 }]);
  if (url.includes('stooq.com')) return 'Symbol,Date,Time,Open,High,Low,Close,Volume\n^SPX,2026-12-26,22:00,6000,6100,5900,6050,123';
  if (url.includes('opentdb.com')) return JSON.stringify({ results: [{
    category: 'General', question: '¿Capital de Uruguay?', correct_answer: 'Montevideo',
    incorrect_answers: ['Rivera', 'Salto', 'Paysandú'] }] });
  return JSON.stringify({ ok: true });
}
async function apiMock(path, options = {}) {
  if (path.startsWith('/api/proxy?url=')) {
    const url = decodeURIComponent(path.slice('/api/proxy?url='.length));
    return { ok: true, status: 200, ms: 12, body: proxyBody(url) };
  }
  if (path === '/api/audio/status') return { ok: true, audio: { ok: true, volume: 50, canSetVolume: true, apps: [] } };
  if (path === '/api/audio/action') return { ok: true };
  if (path.startsWith('/api/mqtt/value')) return { ok: true, configured: true, connected: true,
    value: { payload: 'OFF', at: new Date().toISOString() } };
  if (path === '/api/mqtt/publish') return { ok: true };
  if (path === '/api/ha/entities') return { ok: true, entities: [
    { entityId: 'light.sala', domain: 'light', name: 'Sala', state: 'on' },
    { entityId: 'switch.tv', domain: 'switch', name: 'TV', state: 'off' },
    { entityId: 'sensor.temp', domain: 'sensor', name: 'Temp', state: 'unavailable' }] };
  if (path === '/api/automation/status') return { ok: true, automation:
    { rules: 2, enabled: 1, history: [{ ruleName: 'Noche', ok: true }] } };
  if (path === '/api/automation/rules') return { ok: true, rules: [
    { id: 'noche', name: 'Noche', enabled: true },
    { id: 'viaje', name: 'Viaje', enabled: false }] };
  if (path === '/api/obs/state') return { ok: true, obs: obsState };
  if (path === '/api/obs/action') return { ok: true, label: 'Hecho' };
  if (path === '/api/update') return { ok: true, current: '0.22.0', latest: '0.22.0',
    updateAvailable: false, url: 'https://github.com/jm181987/deck_knj/releases/tag/v0.17.0' };
  return { ok: true };
}
function ctxFor(def) {
  const props = {};
  for (const prop of def.props || []) if (prop.default !== undefined) props[prop.key] = prop.default;
  if (def.id === 'mqtt-toggle') props.topic = 'casa/luz';
  return { id: `test-${def.id}`, props, stats, mode: 'local',
    webhooks: { temperatura: { value: '24.5', at: new Date().toISOString() } },
    api: apiMock, toast: () => {}, history: { samples: [] } };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 25));

test('v0.17.0: catálogo exacto 170, 65 nuevos, render pareado e i18n pt/en', () => {
  assert.equal(WIDGETS.length, 183);
  assert.equal(NEW_IDS.length, 65);
  assert.equal(new Set(WIDGETS.map((w) => w.id)).size, 183);
  assert.equal(Object.keys(RENDERERS).length, 184); // 183 + addon-widget
  for (const id of NEW_IDS) {
    assert.ok(WIDGET_IDS.has(id), `falta ${id}`);
    assert.equal(typeof RENDERERS[id]?.mount, 'function', `sin render ${id}`);
    for (const lang of ['pt', 'en']) {
      assert.ok(WIDGET_I18N[lang][id]?.name, `${lang} sin nombre ${id}`);
      assert.ok(WIDGET_I18N[lang][id]?.description, `${lang} sin descripción ${id}`);
    }
  }
  const byCategory = {};
  for (const w of WIDGETS) byCategory[w.category] = (byCategory[w.category] || 0) + 1;
  assert.deepEqual(byCategory, {
    'Este dispositivo': 23, 'Esta PC / Servidor': 35, Tiempo: 17,
    Productividad: 27, 'Web y datos': 22, Control: 19, IA: 8,
    'Automatización / Casa': 18, KNJ: 6, 'Streaming / OBS': 8,
  });
  assert.equal(TEMPLATE_META.length, 41);
  for (const id of ['vida-diaria', 'herramientas-pro', 'red-y-datos', 'obs-pro']) {
    assert.ok(TEMPLATES[id], `falta plantilla ${id}`);
    assert.ok(TEMPLATE_I18N.pt[id] && TEMPLATE_I18N.en[id]);
    assert.ok(TEMPLATES[id]().widgets.every((w) => WIDGET_IDS.has(w.type)));
  }
  assert.deepEqual(validateConfig(defaultConfig()), []);
  for (const def of WIDGETS) {
    for (const prop of def.props || []) {
      if (NEW_IDS.includes(def.id)) {
        assert.ok(PROP_LABEL_I18N.pt[prop.label] || prop.label === 'Payload',
          `pt sin prop ${prop.label}`);
        assert.ok(PROP_LABEL_I18N.en[prop.label] || prop.label === 'Payload',
          `en sin prop ${prop.label}`);
      }
    }
  }
});

test('v0.17.0: los 65 widgets nuevos montan sin error con datos mock', async () => {
  storage.clear();
  const byId = Object.fromEntries(WIDGETS.map((w) => [w.id, w]));
  for (const id of NEW_IDS) {
    const el = new FakeEl();
    let update = null;
    assert.doesNotThrow(() => { update = RENDERERS[id].mount(el, ctxFor(byId[id])); }, id);
    await tick();
    assert.ok(el.innerHTML.length > 20, `${id} no renderizó: ${el.innerHTML}`);
    assert.doesNotMatch(el.innerHTML, /undefined|NaN/, `${id} renderizó datos inválidos`);
    try { update?.stop?.(); } catch { /* limpieza */ }
  }
});

test('v0.17.0: persistencia local de compras, agua, gastos y portapapeles', async () => {
  storage.clear();
  const byId = Object.fromEntries(WIDGETS.map((w) => [w.id, w]));

  const shopping = new FakeEl();
  RENDERERS['shopping-list'].mount(shopping, ctxFor(byId['shopping-list']));
  shopping.querySelector('.check-add input').value = 'Yerba';
  await shopping.querySelector('[data-add]').click();
  assert.match(storage.get('deck:local:shopping-test-shopping-list'), /Yerba/);
  const shopping2 = new FakeEl();
  RENDERERS['shopping-list'].mount(shopping2, ctxFor(byId['shopping-list']));
  assert.match(shopping2.innerHTML, /Yerba/);

  const water = new FakeEl();
  RENDERERS['water-intake'].mount(water, ctxFor(byId['water-intake']));
  await water.querySelectorAll('[data-w]').find((b) => b.dataset.w === '1').click();
  assert.equal(JSON.parse(storage.get(
    [...storage.keys()].find((k) => k.includes(':water-')))), 1);

  const expenses = new FakeEl();
  RENDERERS['expenses-today'].mount(expenses, ctxFor(byId['expenses-today']));
  expenses.querySelector('[data-label]').value = 'Café';
  expenses.querySelector('[data-amount]').value = '120';
  await expenses.querySelector('[data-add]').click();
  assert.match(expenses.innerHTML, /120/);
  assert.match(storage.get([...storage.keys()].find((k) => k.includes(':expenses-'))), /Café/);

  const clipboard = new FakeEl();
  RENDERERS['panel-clipboard'].mount(clipboard, ctxFor(byId['panel-clipboard']));
  await clipboard.querySelector('[data-paste]').click();
  assert.match(storage.get('deck:local:panel-clipboard-test-panel-clipboard'), /texto pegado/);
});

test('v0.17.0: funciones puras de tiempo, salud, texto y tokens', () => {
  assert.equal(compassPoint(0), 'N');
  assert.equal(compassPoint(90), 'E');
  assert.equal(compassPoint(359), 'N');
  assert.ok(parseDateOnly('2026-02-28'));
  assert.equal(parseDateOnly('2026-02-30'), null);
  assert.deepEqual(daysBetweenDates('2026-12-21', '2026-12-28'), { total: 7, business: 5 });
  assert.deepEqual(exactAge('2000-12-27', new Date(2026, 11, 26)),
    { years: 25, months: 11, days: 29, totalDays: 9495 });
  const moon = moonPhase(new Date('2026-12-26T12:00:00Z'));
  assert.ok(moon.illumination >= 0 && moon.illumination <= 100);
  assert.ok(moon.name);
  const sun = sunTimes(new Date(2026, 11, 26), -30.9053, -55.5508);
  assert.match(sun.sunrise, /^\d{2}:\d{2}$/);
  assert.match(sun.sunset, /^\d{2}:\d{2}$/);
  assert.ok(sun.daylightMin > 600 && sun.daylightMin < 900);
  assert.equal(periodProgress('day', new Date(2026, 11, 26, 12)).percent, 50);
  assert.deepEqual(bmiValue(70, 175), { bmi: 22.9, label: 'Saludable' });
  assert.equal(textToMorse('SOS'), '... --- ...');
  assert.equal(morseToText('... --- ...'), 'sos');
  assert.deepEqual(textStats('Hola mundo.\nOtra línea'), { chars: 22, words: 4, lines: 2, sentences: 1 });
  assert.equal(transformText('hola mundo', 'title'), 'Hola Mundo');
  assert.equal(transformText('a b', 'url'), 'a%20b');
  assert.equal(transformText('A', 'hex'), '41');
  const est = estimateTokens('hola mundo, esto es una prueba');
  assert.ok(est.low <= est.estimate && est.estimate <= est.high);
  assert.equal(systemHealth(stats).score, 100);
  assert.equal(systemHealth({ cpu: { percent: 99 } }).label, 'Atención');
  assert.equal(decodeEntities('&quot;Hola &amp; chau&quot;'), '"Hola & chau"');
});

test('v0.17.0: parsers de stats extras y collectStats con extras', async () => {
  assert.deepEqual(parseMounts('/dev/sda1 / ext4 rw 0 0\nproc /proc proc rw 0 0\n/dev/sdb1 /datos xfs rw 0 0'),
    ['/', '/datos']);
  assert.deepEqual(parseWho('jorge tty1 2026-12-26\nana pts/0 2026-12-26'),
    [{ name: 'jorge', tty: 'tty1' }, { name: 'ana', tty: 'pts/0' }]);
  assert.deepEqual(parseQueryUser(' USERNAME SESSIONNAME ID STATE\n>jorge console 1 Active'),
    [{ name: 'jorge', tty: 'console', state: 'Active' }]);
  assert.deepEqual(parseServices('ssh.service loaded active running SSH\ncron.service loaded active running Cron', 'linux'),
    { count: 2, names: ['ssh', 'cron'] });
  assert.deepEqual(parseServices('Spooler\nThemes', 'win32'), { count: 2, names: ['Spooler', 'Themes'] });
  assert.deepEqual(parseListeningPorts(
    'tcp LISTEN 0 4096 0.0.0.0:8766 0.0.0.0:* users:(("node",pid=1,fd=2))\nudp UNCONN 0 0 127.0.0.1:53 0.0.0.0:*',
    'linux').map((p) => p.port), [53, 8766]);
  assert.deepEqual(parseHwmonFans([{ label: 'CPU', rpm: 1199.6 }, { label: 'X', rpm: 'no' }]),
    [{ label: 'CPU', rpm: 1200 }]);
  const collected = await collectStats();
  assert.ok(collected.extras.agent.pid > 0);
  assert.ok(Array.isArray(collected.extras.interfaces));
  assert.ok(Array.isArray(collected.extras.disks));
});

test('v0.17.0: OBS estado con transición/fuentes/stats y acciones nuevas', async () => {
  const client = new ObsClient({ url: 'ws://127.0.0.1:4455', hostname: '127.0.0.1',
    port: 4455, tls: false, source: 'panel', password: null });
  const calls = [];
  client.request = async (type, data = {}) => {
    calls.push([type, data]);
    if (type === 'GetSceneList') return { currentProgramSceneName: 'Principal',
      scenes: [{ sceneName: 'Principal' }] };
    if (type === 'GetRecordStatus') return { outputActive: false };
    if (type === 'GetStreamStatus') return { outputActive: true, outputTimecode: '00:01:00' };
    if (type === 'GetInputList') return { inputs: [
      { inputName: 'Mic', inputKind: 'wasapi_input_capture' },
      { inputName: 'Música', inputKind: 'ffmpeg_source' }] };
    if (type === 'GetInputMute') return { inputMuted: data.inputName === 'Música' };
    if (type === 'GetSceneTransitionList') return {
      currentSceneTransitionName: 'Fade',
      transitions: [{ transitionName: 'Fade' }, { transitionName: 'Cut' }] };
    if (type === 'GetStats') return { cpuUsage: 2, memoryUsage: 400, activeFps: 60,
      averageFrameRenderTime: 3, renderSkippedFrames: 0, outputSkippedFrames: 0 };
    return {};
  };
  const state = await client.state();
  assert.equal(state.ok, true);
  assert.deepEqual(state.transitions, ['Fade', 'Cut']);
  assert.equal(state.currentTransition, 'Fade');
  assert.equal(state.sources.length, 2);
  assert.equal(state.mics.length, 1);
  assert.equal(state.stats.activeFps, 60);
  assert.equal((await client.action({ action: 'transition', transition: 'Cut' })).ok, true);
  assert.equal((await client.action({ action: 'transition-trigger' })).ok, true);
  assert.ok(calls.some(([type, data]) => type === 'SetCurrentSceneTransition' && data.transitionName === 'Cut'));
  assert.ok(calls.some(([type]) => type === 'TriggerStudioModeTransition'));
  client.close();
});
