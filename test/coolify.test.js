import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runtimeFromEnv } from '../src/runtime.js';
import { AuthStore } from '../src/auth.js';
import { createAgent } from '../src/agent.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'deck-'));
const ADMIN = 'token-admin-de-prueba-1234567890';

test('env: PORT/HOST/DATA_DIR/DECK_PUBLIC/DECK_ADMIN_TOKEN/DECK_PUBLIC_URL', () => {
  const r = runtimeFromEnv({
    PORT: '9000', HOST: '127.0.0.1', DATA_DIR: '/app/data',
    DECK_PUBLIC: '1', DECK_ADMIN_TOKEN: ADMIN,
    DECK_PUBLIC_URL: 'https://deck.knjpro.site/',
  }, { port: 8766, host: '0.0.0.0', dataDir: '/defecto' });
  assert.equal(r.port, 9000);
  assert.equal(r.host, '127.0.0.1');
  assert.equal(r.dataDir, '/app/data');
  assert.equal(r.publicMode, true);
  assert.equal(r.adminToken, ADMIN);
  assert.equal(r.publicUrl, 'https://deck.knjpro.site');
  // Sin env: defaults de config.
  const d = runtimeFromEnv({}, { port: 8766, host: '0.0.0.0', dataDir: '/defecto' });
  assert.deepEqual([d.port, d.host, d.dataDir, d.publicMode, d.adminToken],
    [8766, '0.0.0.0', '/defecto', false, null]);
  assert.equal(runtimeFromEnv({ DECK_PUBLIC: 'false' }).publicMode, false);
  assert.equal(runtimeFromEnv({ DECK_PUBLIC: 'yes' }).publicMode, true);
});

test('env inválida: PORT, DECK_PUBLIC, token corto, URL mala', () => {
  assert.throws(() => runtimeFromEnv({ PORT: 'abc' }), /PORT inválido/);
  assert.throws(() => runtimeFromEnv({ PORT: '70000' }), /PORT inválido/);
  assert.throws(() => runtimeFromEnv({ DECK_PUBLIC: 'quizás' }), /DECK_PUBLIC/);
  assert.throws(() => runtimeFromEnv({ DECK_ADMIN_TOKEN: 'corto' }), /demasiado corto/);
  assert.throws(() => runtimeFromEnv({ DECK_PUBLIC_URL: 'deck.knjpro.site' }), /DECK_PUBLIC_URL/);
});

test('DECK_ADMIN_TOKEN: vale como admin, en disco solo el hash, rotación invalida el anterior', () => {
  const dir = tmp();
  const a1 = new AuthStore(dir, { adminToken: ADMIN });
  assert.equal(a1.adminFromEnv, true);
  assert.equal(a1.adminTokenOnce, null);
  assert.equal(a1.roleFor(ADMIN), 'admin');
  assert.ok(!readFileSync(join(dir, 'state.json'), 'utf8').includes(ADMIN));
  // Rotación: nuevo token por env pisa el hash.
  const NUEVO = 'otro-token-admin-rotado-0987654321';
  const a2 = new AuthStore(dir, { adminToken: NUEVO });
  assert.equal(a2.roleFor(NUEVO), 'admin');
  assert.equal(a2.roleFor(ADMIN), null);
  // Sin env después: el último hash queda (quitar la variable no revoca).
  const a3 = new AuthStore(dir);
  assert.equal(a3.roleFor(NUEVO), 'admin');
});

test('DATA_DIR por env: config y state se crean ahí; PORT/HOST pisan config', () => {
  const dir = join(tmp(), 'datos-coolify');
  const agent = createAgent({ env: { DATA_DIR: dir, PORT: '9876', HOST: '127.0.0.1' } });
  assert.equal(agent.runtime.dataDir, dir);
  assert.equal(agent.runtime.port, 9876);
  assert.equal(agent.runtime.host, '127.0.0.1');
  assert.ok(existsSync(join(dir, 'config.json')));
  assert.ok(existsSync(join(dir, 'state.json')));
});

test('modo público: loopback NO es admin; solo health/estáticos abiertos', async () => {
  const agent = createAgent({
    dataDir: tmp(),
    env: { DECK_PUBLIC: '1', DECK_ADMIN_TOKEN: ADMIN, DECK_PUBLIC_URL: 'https://deck.knjpro.site' },
  });
  const { server, auth } = agent;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (path, token) => fetch(base + path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
  try {
    assert.equal(agent.runtime.publicMode, true);
    // Abiertos: health y estáticos (panel/editor shell).
    assert.equal((await get('/api/health')).status, 200);
    assert.equal((await fetch(base + '/')).status, 200);
    assert.equal((await fetch(base + '/editor')).status, 200);
    // Cerrados sin token, aunque el cliente sea loopback (proxy simulado).
    for (const path of ['/api/stats', '/api/config', '/api/widgets',
      '/api/templates/inicio', '/api/pairing', '/api/devices']) {
      assert.equal((await get(path)).status, 401, path);
    }
    const put = await fetch(base + '/api/config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pages: [{ name: 'X', widgets: [] }] }),
    });
    assert.equal(put.status, 401);
    const regen = await fetch(base + '/api/pairing/regenerate', { method: 'POST' });
    assert.equal(regen.status, 401);
    const webhook = await fetch(base + '/api/webhook/ventas', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: 1 }),
    });
    assert.equal(webhook.status, 401);
    // Token incorrecto tampoco.
    assert.equal((await get('/api/pairing', 'token-falso-largo-123456')).status, 401);
    // Con DECK_ADMIN_TOKEN: editor/pairing/stats funcionan.
    const pairing = await get('/api/pairing', ADMIN);
    assert.equal(pairing.status, 200);
    assert.equal(pairing.body.code, auth.pairCode);
    assert.deepEqual(pairing.body.urls, ['https://deck.knjpro.site']);
    assert.equal((await get('/api/stats', ADMIN)).status, 200);
    assert.equal((await get('/api/widgets', ADMIN)).status, 200);
    // Pairing del teléfono con el código sigue funcionando y da device.
    const pair = await fetch(base + '/api/pair', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: auth.pairCode, name: 'Teléfono' }),
    }).then((r) => r.json());
    assert.equal(pair.ok, true);
    assert.equal((await get('/api/config', pair.token)).status, 200);
    // El dispositivo no es admin: no ve pairing ni dispositivos.
    assert.equal((await get('/api/pairing', pair.token)).status, 401);
    assert.equal((await get('/api/devices', pair.token)).status, 401);
  } finally {
    server.close();
  }
});

test('modo local sigue igual: loopback es admin sin token', async () => {
  const agent = createAgent({ dataDir: tmp(), env: {} });
  const { server } = agent;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal(agent.runtime.publicMode, false);
    const pairing = await fetch(base + '/api/pairing').then((r) => r.json());
    assert.equal(pairing.ok, true);
    assert.ok(pairing.urls.length >= 1);
  } finally {
    server.close();
  }
});
