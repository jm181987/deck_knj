// v0.25.0: estado de la PC en vivo — muestreador compartido 1/s,
// stream SSE con permiso por dispositivo, parsers y cliente con pausa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LiveSampler, createPcLiveCollector, parseDiskstats,
  parseMeminfo, parseNetstatInterfaces, parseProcNetDev, parsePsTop,
  parseSwapUsage } from '../src/pc-live.js';
import { createAgent } from '../src/agent.js';
import { WIDGETS } from '../src/widgets.js';
import { createLiveHistory, createPcLiveClient, semaphore,
  sparklinePoints } from '../public/js/pc-live.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (p) => readFileSync(p, 'utf8');

test('v0.25.0 sampler: compartido entre suscriptores y se apaga sin ellos', async () => {
  let collects = 0;
  const sampler = new LiveSampler({
    intervalMs: 20,
    collect: async () => {
      collects += 1;
      return { at: new Date().toISOString(), seq: collects };
    },
  });
  assert.equal(sampler.status().running, false);
  const a = []; const b = [];
  const unsubA = sampler.subscribe((s) => a.push(s.seq));
  const unsubB = sampler.subscribe((s) => b.push(s.seq));
  await wait(115);
  assert.ok(a.length >= 4, `muestras A: ${a.length}`);
  assert.ok(b.length >= 4, `muestras B: ${b.length}`);
  // Una colecta por muestra, no una por suscriptor.
  assert.ok(collects <= Math.max(a.length, b.length) + 1,
    `collects=${collects} a=${a.length} b=${b.length}`);
  assert.equal(sampler.status().subscribers, 2);
  unsubA();
  assert.equal(sampler.status().running, true);
  unsubB();
  assert.equal(sampler.status().running, false);
  const stoppedAt = collects;
  await wait(70);
  assert.equal(collects, stoppedAt, 'sin suscriptores no muestrea');
});

test('v0.25.0 parsers: red, disco, swap, procesos', () => {
  const net = parseProcNetDev([
    'Inter-| Receive | Transmit',
    ' face |bytes packets errs drop fifo frame compressed multicast|bytes packets',
    '  eth0: 1000 10 0 0 0 0 0 0 2000 20 0 0 0 0 0 0',
    '    lo: 500 5 0 0 0 0 0 0 500 5 0 0 0 0 0 0',
  ].join('\n'));
  assert.deepEqual(net[0], { name: 'eth0', rxBytes: 1000, txBytes: 2000 });

  const disks = parseDiskstats([
    '8 0 sda 100 0 2000 0 100 0 4000 0 0 0 0',
    '8 1 sda1 100 0 2000 0 100 0 4000 0 0 0 0',
    '259 0 nvme0n1 100 0 1000 0 100 0 3000 0 0 0 0',
  ].join('\n'));
  assert.deepEqual(disks.map((d) => d.name), ['sda', 'nvme0n1'],
    'particiones fuera: sin doble conteo');
  assert.equal(disks[0].readBytes, 2000 * 512);

  const mem = parseMeminfo('MemAvailable: 4000000 kB\nSwapTotal: 2000000 kB\nSwapFree: 1500000 kB\n');
  assert.equal(mem.swap.usedPercent, 25);
  assert.equal(parseSwapUsage('total = 2048.00M  used = 512.00M  free = 1536.00M').usedPercent, 25);

  const mac = parseNetstatInterfaces([
    'Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll',
    'en0 1500 <Link#6> aa:bb 10 0 12345 10 0 6789 0',
    'en0 1500 192.168.1 192.168.1.5 10 - 12345 10 - 6789 -',
  ].join('\n'));
  assert.deepEqual(mac, [{ name: 'en0', rxBytes: 12345, txBytes: 6789 }]);

  const ps = parsePsTop(' 123 45.0 2.5 102400 /usr/bin/obs\n 124 1.0 0.5 2048 ps\n');
  assert.equal(ps.length, 1);
  assert.equal(ps[0].name, 'obs');
  assert.equal(ps[0].memBytes, 102400 * 1024);
});

test('v0.25.0 colector: muestra completa en esta máquina', async () => {
  const collect = createPcLiveCollector({
    platform: process.platform,
    obs: { configured: false },
    audioProvider: async () => ({ ok: true, volume: 40, muted: false,
      micMuted: true, apps: [] }),
    activeWindowProvider: async () => ({ ok: true, app: 'OBS', title: 'Escena', pid: 7 }),
  });
  const first = await collect();
  await wait(30);
  const sample = await collect();
  assert.equal(sample.seq, 2);
  assert.equal(sample.intervalMs, 1000);
  assert.ok(sample.cpu.coreCount >= 1);
  assert.equal(sample.cpu.cores.length, sample.cpu.coreCount);
  assert.ok(sample.ram.total > 0);
  assert.ok(Array.isArray(sample.network.interfaces));
  assert.ok(Array.isArray(sample.disks));
  assert.ok(sample.processes.count >= 1);
  assert.ok(sample.processes.topCpu.length >= 1);
  assert.equal(sample.activeWindow.app, 'OBS');
  assert.equal(sample.audio.volume, 40);
  assert.equal(sample.obs.configured, false);
  assert.ok('swap' in sample && 'gpu' in sample && 'battery' in sample
    && 'temperature' in sample && Array.isArray(sample.fans));
  assert.ok(first.at <= sample.at);
});

async function readSse(url, token, { until, timeoutMs = 3000 } = {}) {
  const controller = new AbortController();
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal: controller.signal,
  });
  if (!res.ok || !res.body) return { status: res.status, events: [], controller, res };
  const events = [];
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline && !until(events)) {
      const { done, value } = await Promise.race([
        reader.read(),
        wait(Math.max(1, deadline - Date.now())).then(() => ({ done: true })),
      ]);
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let split;
      while ((split = buffer.indexOf('\n\n')) >= 0) {
        const chunk = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        const event = chunk.split('\n').find((l) => l.startsWith('event:'))
          ?.slice(6).trim();
        const data = chunk.split('\n').find((l) => l.startsWith('data:'));
        if (event && data) events.push({ event, data: JSON.parse(data.slice(5)) });
      }
    }
  } catch { /* abort */ }
  return { status: res.status, events, controller, reader };
}

test('v0.25.0 stream: permiso, muestras compartidas y revocación corta', async () => {
  let collects = 0;
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-live-')),
    pcLiveIntervalMs: 20,
    pcLiveCollect: async () => {
      collects += 1;
      return { at: new Date().toISOString(), seq: collects,
        cpu: { percent: 10 }, ram: { usedPercent: 20 } };
    },
  });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  try {
    const pair = await fetch(`${base}/api/pair`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: agent.auth.pairCode, name: 'Teléfono vivo' }),
    }).then((r) => r.json());
    // Sin permiso: 403, no stream.
    const denied = await fetch(`${base}/api/pc/live/stream`,
      { headers: { Authorization: `Bearer ${pair.token}` } });
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).code, 'sin-permiso-dispositivo');
    assert.equal(collects, 0, 'sin suscriptores no se muestrea');

    await fetch(`${base}/api/pc/permissions/${pair.deviceId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: 'read' }),
    });
    // Dos clientes a la vez: mismas muestras, una colecta por tick.
    const [one, two] = await Promise.all([
      readSse(`${base}/api/pc/live/stream`, pair.token,
        { until: (e) => e.filter((x) => x.event === 'sample').length >= 4 }),
      readSse(`${base}/api/pc/live/stream`, null,
        { until: (e) => e.filter((x) => x.event === 'sample').length >= 4 }),
    ]);
    assert.equal(one.status, 200);
    assert.equal(one.events[0].event, 'hello');
    assert.equal(one.events[0].data.intervalMs, 20);
    const samples = one.events.filter((e) => e.event === 'sample');
    assert.ok(samples.length >= 4);
    assert.ok(collects <= samples.length + 3,
      `collects=${collects} samples=${samples.length}: no compartido`);
    const status = await fetch(`${base}/api/pc/live/status`,
      { headers: { Authorization: `Bearer ${pair.token}` } }).then((r) => r.json());
    assert.equal(status.ok, true);
    assert.equal(status.intervalMs, 20);
    one.controller.abort(); two.controller.abort();
    await wait(60);
    assert.equal(agent.pcLive.status().subscribers, 0);
    const stoppedAt = collects;
    await wait(70);
    assert.equal(collects, stoppedAt, 'al cerrar los clientes se apaga');

    // Revocar corta el stream abierto.
    const streamPromise = readSse(`${base}/api/pc/live/stream`, pair.token,
      { until: (e) => e.some((x) => x.event === 'error'), timeoutMs: 3000 });
    await wait(80);
    await fetch(`${base}/api/pc/permissions/${pair.deviceId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: 'none' }),
    });
    const cut = await streamPromise;
    assert.ok(cut.events.some((e) => e.event === 'error'
      && e.data.code === 'sin-permiso-dispositivo'), 'revocación corta el stream');
  } finally {
    agent.server.close();
  }
});

test('v0.25.0 stream: en público nunca hay estado del servidor', async () => {
  const agent = createAgent({
    dataDir: mkdtempSync(join(tmpdir(), 'deck-live-pub-')),
    publicMode: true, adminToken: 'token-admin-de-prueba',
    pcLiveCollect: async () => ({ at: new Date().toISOString() }),
  });
  await new Promise((r) => agent.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${agent.server.address().port}`;
  try {
    const res = await fetch(`${base}/api/pc/live/stream`,
      { headers: { Authorization: 'Bearer token-admin-de-prueba' } });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).code, 'publico');
  } finally {
    agent.server.close();
  }
});

test('v0.25.0 cliente: pausa corta el stream y seguir reconecta', async () => {
  let fetches = 0;
  const states = [];
  const samples = [];
  const client = createPcLiveClient({
    getToken: () => 'token',
    onSample: (s) => samples.push(s),
    onState: (state) => states.push(state),
    fetchImpl: async (url, opts) => {
      fetches += 1;
      assert.equal(url, '/api/pc/live/stream');
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(
            'event: sample\ndata: {"seq":1,"cpu":{"percent":5}}\n\n'));
          opts.signal.addEventListener('abort', () => {
            try { controller.error(new Error('abort')); } catch { /* cerrado */ }
          });
        },
      });
      return { ok: true, status: 200, body: stream };
    },
  });
  client.start();
  await wait(40);
  assert.equal(samples.length, 1);
  assert.equal(client.state, 'live');
  client.pause();
  assert.equal(client.state, 'paused');
  const fetchesAtPause = fetches;
  await wait(60);
  assert.equal(fetches, fetchesAtPause, 'pausado no reconecta');
  client.resume();
  await wait(40);
  assert.ok(fetches > fetchesAtPause, 'seguir reconecta');
  client.stop();
  assert.ok(states.includes('paused'));
});

test('v0.25.0 frontend: semáforos, gráfica 60 e historial', () => {
  assert.equal(semaphore(50), 'ok');
  assert.equal(semaphore(80), 'warn');
  assert.equal(semaphore(95), 'bad');
  assert.equal(semaphore(10, { warn: 35, bad: 15, invert: true }), 'bad');
  assert.equal(semaphore(null), 'na');
  assert.ok(sparklinePoints([1, 2, 3], 120, 36, 100).includes(','));
  const history = createLiveHistory(60);
  for (let i = 0; i < 75; i += 1) {
    history.push({ cpu: { percent: i }, ram: { usedPercent: i },
      network: { rxRate: i, txRate: i }, diskIo: { readRate: i, writeRate: i } });
  }
  assert.equal(history.series.cpu.length, 60);
  assert.equal(history.series.cpu[59], 74);
  // Widget registrado y explorador con auto-refresh/aviso de carpeta.
  assert.ok(WIDGETS.some((w) => w.id === 'pc-live'));
  assert.equal(WIDGETS.length, 179);
  const explorer = read('public/js/pc-access.js');
  assert.match(explorer, /systemRefreshSec: \{ processes: 2, logs: 2 \}/);
  assert.match(explorer, /La carpeta cambió desde que la abriste/);
  assert.match(explorer, /document\.hidden/);
  const live = read('public/js/pc-live.js');
  assert.match(live, /visibilitychange/);
  assert.match(live, /Última muestra/);
});
