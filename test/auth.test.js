import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuthStore } from '../src/auth.js';

const fresh = () => new AuthStore(mkdtempSync(join(tmpdir(), 'deck-')));

test('pairing: código correcto da token de dispositivo y se consume', () => {
  const auth = fresh();
  const code = auth.pairCode;
  const r = auth.pair(code, 'Moto viejo');
  assert.equal(r.ok, true);
  assert.equal(auth.roleFor(r.token), 'device');
  assert.notEqual(auth.pairCode, code); // un solo uso
  assert.equal(auth.pair(code).ok, false);
});

test('pairing: 5 fallos bloquean 5 minutos', () => {
  const auth = fresh();
  const now = Date.now();
  for (let i = 0; i < 5; i++) auth.pair('xxxxxx', 'x', now);
  const r = auth.pair(auth.pairCode, 'x', now + 1000);
  assert.equal(r.ok, false);
  assert.match(r.error, /Demasiados/);
  assert.equal(auth.pair(auth.pairCode, 'x', now + 6 * 60_000).ok, true);
});

test('token admin solo se muestra una vez y en disco va el hash', () => {
  const dir = mkdtempSync(join(tmpdir(), 'deck-'));
  const a1 = new AuthStore(dir);
  assert.ok(a1.adminTokenOnce);
  assert.equal(a1.roleFor(a1.adminTokenOnce), 'admin');
  const onDisk = readFileSync(join(dir, 'state.json'), 'utf8');
  assert.ok(!onDisk.includes(a1.adminTokenOnce));
  const a2 = new AuthStore(dir);
  assert.equal(a2.adminTokenOnce, null);
  assert.equal(a2.roleFor(a1.adminTokenOnce), 'admin');
});

test('revocar dispositivo invalida su token', () => {
  const auth = fresh();
  const r = auth.pair(auth.pairCode, 'Teléfono');
  assert.equal(auth.listDevices().length, 1);
  assert.equal(auth.revokeDevice(r.deviceId), true);
  assert.equal(auth.roleFor(r.token), null);
});
