import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgent } from '../src/agent.js';

let server, base;
before(async () => {
  const agent = createAgent({ dataDir: mkdtempSync(join(tmpdir(), 'deck-')) });
  server = agent.server;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('privacidad: página servida en /privacidad y enlazada en panel y editor', async () => {
  const res = await fetch(base + '/privacidad');
  assert.equal(res.status, 200);
  const html = await res.text();
  // Finalidad, IA, terceros, permisos/revocación, borrado y sin suscripción.
  for (const needle of [
    'Para qué se usan los datos',
    'Inteligencia artificial (solo si la configurás)',
    'api.openai.com',
    'api.github.com/repos/jm181987/deck_knj',
    'Permisos por teléfono',
    'Revocar',
    'Borrar tus datos',
    'data/backups/',
    'Sin suscripción',
    'no publica reseñas ni testimonios',
    'persona física',
  ]) assert.ok(html.includes(needle), `falta en privacidad: ${needle}`);

  for (const path of ['/', '/editor']) {
    const page = await fetch(base + path).then((r) => r.text());
    assert.ok(page.includes('href="/privacidad"'), `${path} no enlaza /privacidad`);
  }
});

test('privacidad: README enlaza la política', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes('public/privacidad.html'));
});
