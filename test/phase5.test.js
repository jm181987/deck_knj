import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import net from 'node:net';
import { AutomationStore, parseCron, cronMatches, normalizeRule } from '../src/automation.js';
import { MqttClient, loadMqttConfig, MqttParser, packet, buildPublish,
  parsePublish, topicMatches, encodeRemainingLength, decodeRemainingLength } from '../src/mqtt.js';
import { HomeAssistant, loadHaConfig, entityView } from '../src/homeassistant.js';
import { createAgent } from '../src/agent.js';
import { WIDGETS, WIDGET_CATEGORIES } from '../src/widgets.js';
import { TEMPLATES, TEMPLATE_META } from '../src/config.js';

const HA_TOKEN = '<redacted>';
const MQTT_PASS = '<redacted>';

// --- Mock Home Assistant ---
let haMock, haBase, haCalls = [];
let haState = {
  'light.living': { entity_id: 'light.living', state: 'off',
    attributes: { friendly_name: 'Luz living', brightness: 128 } },
  'switch.calefon': { entity_id: 'switch.calefon', state: 'on',
    attributes: { friendly_name: 'Calefón' } },
  'climate.termostato': { entity_id: 'climate.termostato', state: 'heat',
    attributes: { friendly_name: 'Termostato', current_temperature: 21.5,
      temperature: 23, hvac_mode: 'heat', hvac_modes: ['off', 'heat', 'cool'] } },
  'scene.cine': { entity_id: 'scene.cine', state: 'scening',
    attributes: { friendly_name: 'Cine' } },
  'sensor.temp': { entity_id: 'sensor.temp', state: '24.2',
    attributes: { friendly_name: 'Temperatura', unit_of_measurement: '°C' } },
};
before(async () => {
  haMock = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      haCalls.push({ method: req.method, url: req.url,
        auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
      const send = (code, data) => {
        res.writeHead(code, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      if (req.headers.authorization !== `Bearer ${HA_TOKEN}`) {
        return send(401, { message: 'Unauthorized' });
      }
      if (req.url === '/api/') return send(200, { message: 'API running.' });
      if (req.url === '/api/states') return send(200, Object.values(haState));
      const stateMatch = req.url.match(/^\/api\/states\/(.+)$/);
      if (stateMatch) {
        const e = haState[decodeURIComponent(stateMatch[1])];
        return e ? send(200, e) : send(404, { message: 'not found' });
      }
      const svc = req.url.match(/^\/api\/services\/([a-z_]+)\/([a-z_]+)$/);
      if (svc && req.method === 'POST') {
        const parsed = JSON.parse(body || '{}');
        const e = haState[parsed.entity_id];
        if (e) {
          if (svc[2] === 'turn_on') e.state = 'on';
          if (svc[2] === 'turn_off') e.state = 'off';
          if (svc[2] === 'toggle') e.state = e.state === 'on' ? 'off' : 'on';
          if (parsed.brightness_pct) e.attributes.brightness = Math.round(parsed.brightness_pct / 100 * 255);
        }
        return send(200, e ? [e] : []);
      }
      return send(404, {});
    });
  });
  await new Promise((r) => haMock.listen(0, '127.0.0.1', r));
  haBase = `http://127.0.0.1:${haMock.address().port}`;
});
after(() => haMock.close());

// --- Mock broker MQTT 3.1.1 (usa el codec propio para hablar el protocolo) ---
function startMockBroker() {
  const clients = new Set();
  const received = [];
  const server = net.createServer((socket) => {
    const parser = new MqttParser();
    const subs = [];
    clients.add(socket);
    socket.on('data', (chunk) => {
      for (const p of parser.push(chunk)) {
        if (p.type === 1) { // CONNECT -> CONNACK ok
          socket.write(packet(2, 0, Buffer.from([0, 0])));
        } else if (p.type === 8) { // SUBSCRIBE -> SUBACK + retained
          const id = p.body.readUInt16BE(0);
          let off = 2;
          const codes = [];
          while (off < p.body.length) {
            const len = p.body.readUInt16BE(off);
            const topic = p.body.subarray(off + 2, off + 2 + len).toString();
            subs.push(topic);
            codes.push(1);
            off += 2 + len + 1;
            if (topic === 'casa/temp') {
              socket.write(buildPublish({ topic, payload: '24.5', qos: 1, retain: true, packetId: 77 }));
            }
          }
          socket.write(packet(9, 0, Buffer.concat([
            Buffer.from([(id >> 8) & 0xff, id & 0xff]), Buffer.from(codes)])));
        } else if (p.type === 3) { // PUBLISH -> PUBACK + eco a suscriptores
          const msg = parsePublish(p);
          received.push(msg);
          if (msg.qos === 1) {
            socket.write(packet(4, 0, Buffer.from([(msg.packetId >> 8) & 0xff, msg.packetId & 0xff])));
          }
          for (const other of clients) {
            other.write(buildPublish({ topic: msg.topic, payload: msg.payload, qos: 0 }));
          }
        } else if (p.type === 12) { // PINGREQ -> PINGRESP
          socket.write(packet(13, 0, Buffer.alloc(0)));
        } else if (p.type === 14) {
          socket.end();
        }
      }
    });
    socket.on('close', () => clients.delete(socket));
    socket.on('error', () => clients.delete(socket));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({
      server, received, port: server.address().port,
      close: () => { for (const c of clients) c.destroy(); server.close(); },
    }));
  });
}
const waitFor = async (fn, ms = 4000) => {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
};
const tmp = () => mkdtempSync(join(tmpdir(), 'deck-auto-'));

test('catálogo v0.10: 170 widgets, categoría Automatización / Casa, plantillas Casa y Automatización', () => {
  assert.equal(WIDGETS.length, 183);
  assert.ok(WIDGET_CATEGORIES.includes('Automatización / Casa'));
  assert.equal(WIDGETS.filter((w) => w.category === 'Automatización / Casa').length, 18);
  for (const id of ['casa', 'automatizacion']) {
    assert.ok(TEMPLATES[id]().widgets.every((w) => WIDGETS.some((r) => r.id === w.type)));
    assert.ok(TEMPLATE_META.some((t) => t.id === id));
  }
  assert.equal(TEMPLATE_META.length, 41);
});

test('cron simple: parseo, rangos, pasos y rechazo de inválidos', () => {
  assert.ok(parseCron('0 9 * * 1-5'));
  assert.ok(parseCron('*/15 * * * *'));
  assert.equal(parseCron('0 9 * *'), null);
  assert.equal(parseCron('99 * * * *'), null);
  assert.equal(parseCron('a b c d e'), null);
  const monday9 = new Date(2026, 11, 28, 9, 0); // lunes
  assert.ok(cronMatches('0 9 * * 1-5', monday9));
  assert.ok(!cronMatches('0 9 * * 1-5', new Date(2026, 11, 27, 9, 0))); // domingo
  assert.ok(cronMatches('*/15 * * * *', new Date(2026, 11, 28, 9, 45)));
  assert.ok(!cronMatches('*/15 * * * *', new Date(2026, 11, 28, 9, 46)));
});

test('regla por horario: dispara una vez por minuto y registra historial', async () => {
  const notes = [];
  const store = new AutomationStore(tmp(), {
    executors: { notify: (n) => notes.push(n) },
  });
  const { ok, rule } = store.addRule({
    name: 'Buen día', trigger: { type: 'schedule', cron: '0 9 * * *' },
    action: { type: 'notify', message: 'Buen día' }, cooldownSec: 0,
  });
  assert.ok(ok);
  const at9 = new Date(2026, 11, 28, 9, 0);
  await store.tick(at9);
  await store.tick(at9); // mismo minuto: no repite
  assert.equal(notes.length, 1);
  assert.equal(store.history()[0].ruleId, rule.id);
  assert.equal(store.notifications()[0].message, 'Buen día');
});

test('regla por umbral de stat y de dispositivo: borde, no repite', async () => {
  let cpu = 50;
  const fired = [];
  const store = new AutomationStore(tmp(), {
    statsProvider: async () => ({ cpu: { percent: cpu } }),
    executors: { notify: (n) => fired.push(n.message) },
  });
  store.addRule({ name: 'CPU alta', cooldownSec: 0,
    trigger: { type: 'stat', metric: 'cpu.percent', operator: '>', threshold: 80 },
    action: { type: 'notify', message: 'CPU alta' } });
  store.addRule({ name: 'Batería baja', cooldownSec: 0,
    trigger: { type: 'stat', metric: 'device.battery', operator: '<', threshold: 20 },
    action: { type: 'notify', message: 'Batería baja' } });
  await store.tick();
  assert.equal(fired.length, 0);
  cpu = 95;
  store.reportDevice({ battery: 15 });
  await store.tick();
  assert.deepEqual(fired.sort(), ['Batería baja', 'CPU alta']);
  await store.tick(); // sigue en el mismo estado: no repite
  assert.equal(fired.length, 2);
  cpu = 10;
  await store.tick();
  cpu = 99;
  await store.tick(); // nuevo cruce: dispara de nuevo
  assert.equal(fired.length, 3);
});

test('regla cuota IA 80/100 y sitio caído', async () => {
  let pct = 50, siteOk = true;
  const fired = [];
  const store = new AutomationStore(tmp(), {
    aiUsageProvider: () => ({ tokenPct: pct, requestPct: 0 }),
    fetchImpl: async () => {
      if (!siteOk) throw new Error('red');
      return { ok: true, status: 200 };
    },
    executors: { notify: (n) => fired.push(n.message) },
  });
  store.addRule({ name: 'Cuota 80', cooldownSec: 0,
    trigger: { type: 'ai-quota', threshold: 80 },
    action: { type: 'notify', message: 'Cuota IA 80%' } });
  store.addRule({ name: 'Sitio', cooldownSec: 0,
    trigger: { type: 'site', url: 'https://ejemplo.test/' },
    action: { type: 'notify', message: 'Sitio caído' } });
  await store.tick();
  assert.equal(fired.length, 0);
  pct = 85; siteOk = false;
  store.siteCache.clear();
  await store.tick();
  assert.deepEqual(fired.sort(), ['Cuota IA 80%', 'Sitio caído']);
});

test('webhook saliente: solo hosts permitidos, reintento acotado en 5xx', async () => {
  let attempts = 0;
  const store = new AutomationStore(tmp(), {
    webhookHosts: ['hooks.ejemplo.test'],
    sleep: async () => {},
    fetchImpl: async () => {
      attempts += 1;
      return attempts < 3 ? { ok: false, status: 503 } : { ok: true, status: 200 };
    },
  });
  const denied = await store.sendWebhook('https://otro.test/hook', {});
  assert.equal(denied.ok, false);
  assert.match(denied.error, /DECK_WEBHOOK_HOSTS/);
  const ok = await store.sendWebhook('https://hooks.ejemplo.test/hook', { a: 1 });
  assert.ok(ok.ok);
  assert.equal(attempts, 3);
});

test('regla sensible requiere aprobación: no ejecuta hasta aprobar', async () => {
  const executed = [];
  let approval = null;
  const store = new AutomationStore(tmp(), {
    executors: {
      action: async (id) => { executed.push(id); return { ok: true, label: 'hecha' }; },
      proposeApproval: (p) => { approval = { id: 'ap1', ...p }; return approval; },
    },
  });
  const { rule } = store.addRule({ name: 'Sensible', requiresApproval: true,
    trigger: { type: 'webhook' },
    action: { type: 'action', actionId: 'abrir-knj' } });
  const result = await store.fire(rule, 'webhook entrante');
  assert.ok(result.pendingApproval);
  assert.equal(executed.length, 0);
  assert.equal(approval.kind, 'automation');
  assert.equal(approval.ruleId, rule.id);
  const done = await store.executeApproved(rule.id);
  assert.ok(done.ok);
  assert.deepEqual(executed, ['abrir-knj']);
});

test('validación de reglas: errores claros', () => {
  assert.equal(normalizeRule({ trigger: { type: 'schedule', cron: 'mal' },
    action: { type: 'log' } }).ok, false);
  assert.equal(normalizeRule({ trigger: { type: 'stat', metric: 'nope', threshold: 1 },
    action: { type: 'log' } }).ok, false);
  assert.equal(normalizeRule({ trigger: { type: 'ai-quota', threshold: 50 },
    action: { type: 'log' } }).ok, false);
  const hook = normalizeRule({ trigger: { type: 'webhook' }, action: { type: 'log' } });
  assert.ok(hook.ok && hook.rule.trigger.secret.length >= 16);
});

test('MQTT codec: remaining length, publish y comodines', () => {
  for (const n of [0, 127, 128, 16383, 16384, 2097151]) {
    const enc = encodeRemainingLength(n);
    assert.equal(decodeRemainingLength(enc).value, n);
  }
  const parser = new MqttParser();
  const wire = buildPublish({ topic: 'casa/luz', payload: 'ON', qos: 1, packetId: 9 });
  const [p] = parser.push(wire.subarray(0, 3));
  assert.equal(p, undefined); // incompleto: espera
  const [full] = parser.push(wire.subarray(3));
  const msg = parsePublish(full);
  assert.equal(msg.topic, 'casa/luz');
  assert.equal(msg.payload, 'ON');
  assert.equal(msg.packetId, 9);
  assert.ok(topicMatches('casa/+/temp', 'casa/living/temp'));
  assert.ok(topicMatches('casa/#', 'casa/living/temp'));
  assert.ok(!topicMatches('casa/+/temp', 'casa/living/humedad'));
});

test('MQTT contra broker mock: conecta, suscribe, recibe retained y publica QoS1', async () => {
  const broker = await startMockBroker();
  const config = loadMqttConfig({
    DECK_MQTT_URL: `mqtt://127.0.0.1:${broker.port}`,
    DECK_MQTT_USERNAME: 'deck', DECK_MQTT_PASSWORD: MQTT_PASS,
    DECK_MQTT_TOPICS: 'casa/temp',
  });
  const client = new MqttClient(config, { reconnectBaseMs: 100 });
  try {
    client.start();
    assert.ok(await waitFor(() => client.connected), 'conecta');
    assert.ok(await waitFor(() => client.value('casa/temp')?.payload === '24.5'),
      'recibe retained');
    const pub = await client.publish('casa/luz/set', 'ON');
    assert.ok(pub.ok, pub.error);
    assert.ok(broker.received.some((m) => m.topic === 'casa/luz/set' && m.payload === 'ON'));
    const status = JSON.stringify(client.status());
    assert.ok(!status.includes(MQTT_PASS), 'la clave MQTT no sale en status');
  } finally {
    client.stop();
    broker.close();
  }
});

test('MQTT sin configurar: estado honesto', async () => {
  const client = new MqttClient(null);
  assert.equal(client.status().configured, false);
  assert.match(client.status().error, /DECK_MQTT_URL/);
  const pub = await client.publish('casa/luz', 'ON');
  assert.equal(pub.ok, false);
});

test('Home Assistant mock: descubrimiento, estado, switch, luz con brillo, clima', async () => {
  const ha = new HomeAssistant(loadHaConfig({
    DECK_HA_URL: haBase, DECK_HA_TOKEN: HA_TOKEN,
  }));
  assert.ok(ha.configured);
  const health = await ha.health();
  assert.ok(health.ok);
  const all = await ha.entities({ refresh: true });
  assert.ok(all.ok && all.entities.length >= 5);
  const lights = await ha.entities({ domain: 'light' });
  assert.deepEqual(lights.entities.map((e) => e.entityId), ['light.living']);
  const climate = await ha.state('climate.termostato');
  assert.equal(climate.entity.currentTemperature, 21.5);
  assert.equal(climate.entity.temperature, 23);
  const light = await ha.callService('light.living', 'turn_on', { brightnessPct: 40 });
  assert.ok(light.ok);
  assert.equal(light.entity.state, 'on');
  assert.equal(light.entity.brightness, 40);
  const sw = await ha.callService('switch.calefon', 'toggle');
  assert.equal(sw.entity.state, 'off');
  const scene = await ha.callService('scene.cine', 'turn_on');
  assert.ok(scene.ok);
  // Servicio fuera de allowlist: rechazado sin llamar a HA.
  const before = haCalls.length;
  const denied = await ha.callService('sensor.temp', 'turn_on');
  assert.equal(denied.ok, false);
  assert.equal(haCalls.length, before);
  // El token viaja solo en el header al HA, nunca en vistas.
  assert.ok(haCalls.every((c) => c.auth === `Bearer ${HA_TOKEN}`));
  assert.ok(!JSON.stringify(all.entities).includes(HA_TOKEN));
  assert.ok(!JSON.stringify(ha.status()).includes(HA_TOKEN));
});

test('Home Assistant sin configurar / token malo: estado honesto sin filtrar', async () => {
  const none = new HomeAssistant(null);
  assert.equal(none.status().configured, false);
  assert.match(none.status().error, /DECK_HA_URL/);
  const bad = new HomeAssistant(loadHaConfig({
    DECK_HA_URL: haBase, DECK_HA_TOKEN: 'token-malo',
  }));
  const r = await bad.entities({ refresh: true });
  assert.equal(r.ok, false);
  assert.match(r.error, /401/);
  assert.ok(!JSON.stringify(r).includes('token-malo'));
  assert.equal(entityView(null), null);
});

test('API fase 5: reglas admin, webhook con secreto, HA/MQTT sin filtrar claves', async () => {
  const broker = await startMockBroker();
  const agent = createAgent({
    dataDir: tmp(),
    env: {
      DECK_HA_URL: haBase, DECK_HA_TOKEN: HA_TOKEN,
      DECK_MQTT_URL: `mqtt://127.0.0.1:${broker.port}`,
      DECK_MQTT_PASSWORD: MQTT_PASS, DECK_MQTT_TOPICS: 'casa/temp',
      DECK_WEBHOOK_HOSTS: 'hooks.ejemplo.test',
    },
  });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  const call = async (path, opts = {}) => {
    const res = await fetch(base + path, {
      ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  try {
    const health = await call('/api/health');
    assert.equal(health.body.version, '0.27.3');
    // Crear regla webhook -> notify (localhost = admin en modo local).
    const created = await call('/api/automation/rules', { method: 'POST',
      body: JSON.stringify({ name: 'Aviso externo',
        trigger: { type: 'webhook' },
        action: { type: 'notify', message: 'Llegó un webhook' } }) });
    assert.equal(created.status, 200);
    const rule = created.body.rule;
    assert.ok(rule.trigger.secret);
    // Secreto incorrecto: 401 y no dispara.
    const bad = await call(`/api/automation/webhook/${rule.id}`, { method: 'POST',
      headers: { 'x-deck-secret': 'incorrecto' }, body: '{}' });
    assert.equal(bad.status, 401);
    const good = await call(`/api/automation/webhook/${rule.id}`, { method: 'POST',
      headers: { 'x-deck-secret': rule.trigger.secret }, body: '{"x":1}' });
    assert.equal(good.status, 200);
    assert.ok(good.body.fired);
    const notifs = await call('/api/automation/notifications');
    assert.equal(notifs.body.notifications[0].message, 'Llegó un webhook');
    // Pausar y borrar.
    const paused = await call(`/api/automation/rules/${rule.id}`, { method: 'PUT',
      body: JSON.stringify({ enabled: false }) });
    assert.equal(paused.body.rule.enabled, false);
    // HA por API: entidades y servicio, sin token en respuestas.
    const entities = await call('/api/ha/entities?domain=light,switch');
    assert.ok(entities.body.entities.length >= 2);
    assert.ok(!JSON.stringify(entities.body).includes(HA_TOKEN));
    const svc = await call('/api/ha/service', { method: 'POST',
      body: JSON.stringify({ entityId: 'light.living', service: 'turn_off' }) });
    assert.ok(svc.body.ok);
    // MQTT por API: publicar y leer valor.
    assert.ok(await waitFor(() => agent.mqtt.connected));
    const pub = await call('/api/mqtt/publish', { method: 'POST',
      body: JSON.stringify({ topic: 'casa/luz/set', payload: 'OFF' }) });
    assert.ok(pub.body.ok, pub.body.error);
    const val = await call('/api/mqtt/value?topic=casa/temp');
    assert.equal(val.body.value?.payload, '24.5');
    const info = await call('/api/automation/config-info');
    const infoText = JSON.stringify(info.body);
    assert.ok(!infoText.includes(HA_TOKEN) && !infoText.includes(MQTT_PASS));
    assert.ok(info.body.envVars.some((v) => v.name === 'DECK_HA_TOKEN'));
    assert.ok(info.body.envVars.some((v) => v.name === 'DECK_MQTT_URL'));
    assert.ok(info.body.envVars.some((v) => v.name === 'DECK_WEBHOOK_HOSTS'));
    const del = await call(`/api/automation/rules/${rule.id}`, { method: 'DELETE' });
    assert.ok(del.body.ok);
  } finally {
    agent.automation.stop();
    agent.mqtt.stop();
    agent.server.close();
    broker.close();
  }
});

test('API pública sin configurar: estado honesto HA/MQTT', async () => {
  const agent = createAgent({ dataDir: tmp(), env: {}, publicMode: true,
    adminToken: 'token-admin-de-prueba-123456' });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  const auth = { Authorization: 'Bearer token-admin-de-prueba-123456' };
  try {
    const status = await (await fetch(`${base}/api/automation/status`, { headers: auth })).json();
    assert.equal(status.mqtt.configured, false);
    assert.equal(status.ha.configured, false);
    assert.match(status.mqtt.error, /DECK_MQTT_URL/);
    assert.match(status.ha.error, /DECK_HA_URL/);
    // Sin token en modo público: 401.
    const anon = await fetch(`${base}/api/automation/rules`);
    assert.equal(anon.status, 401);
  } finally {
    agent.automation.stop();
    agent.mqtt.stop();
    agent.server.close();
  }
});

test('eliminar módulos con deshacer: posición exacta y datos del dueño', async () => {
  const { removeWidget, restoreWidget, widgetHasUserData } =
    await import('../public/js/reorder.js');
  const pages = [
    { name: 'Casa', widgets: [
      { id: 'a', type: 'clock' }, { id: 'b', type: 'notes' }, { id: 'c', type: 'battery' }] },
    { name: 'Otra', widgets: [{ id: 'd', type: 'clock' }] },
  ];
  const { pages: next, removed } = removeWidget(pages, 0, 'b');
  assert.deepEqual(next[0].widgets.map((w) => w.id), ['a', 'c']);
  assert.equal(removed.index, 1);
  assert.equal(pages[0].widgets.length, 3); // original intacto
  const restored = restoreWidget(next, removed);
  assert.deepEqual(restored[0].widgets.map((w) => w.id), ['a', 'b', 'c']);
  // Restaurar dos veces no duplica; borrar inexistente no rompe.
  assert.deepEqual(restoreWidget(restored, removed)[0].widgets.map((w) => w.id), ['a', 'b', 'c']);
  assert.equal(removeWidget(pages, 0, 'nope').removed, null);
  assert.equal(removeWidget(pages, 9, 'a').removed, null);
  assert.ok(widgetHasUserData({ type: 'notes' }));
  assert.ok(widgetHasUserData({ type: 'checklist' }));
  assert.ok(widgetHasUserData({ type: 'text', props: { text: 'hola' } }));
  assert.ok(!widgetHasUserData({ type: 'clock' }));
  assert.ok(!widgetHasUserData(null));
});

test('interfaz moderna: iconos SVG propios sin emojis y borrado en editor', async () => {
  const { iconSvg, ICON_NAMES } = await import('../public/js/icons.js');
  const { readFile } = await import('node:fs/promises');
  const read = (f) => readFile(new URL(`../${f}`, import.meta.url), 'utf8');
  for (const symbol of ['◷', '🔔', '💡', '⌂', '⚙', 'trash']) {
    assert.match(iconSvg(symbol), /^<svg /);
    assert.ok(!iconSvg(symbol).includes(symbol) || symbol === 'trash');
  }
  assert.ok(ICON_NAMES.length >= 40);
  const editor = await read('public/js/editor.js');
  assert.match(editor, /widget-delete/);
  assert.match(editor, /deleteSelectedWidget/);
  assert.match(editor, /Deshacer/);
  assert.match(editor, /'Delete', 'Backspace'/);
  const css = await read('public/css/app.css');
  assert.match(css, /Interfaz moderna v0\.8/);
  assert.match(css, /focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  const index = await read('public/index.html');
  assert.ok(!index.includes('⟳') && !index.includes('⛶'));
});
