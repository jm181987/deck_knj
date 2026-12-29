// v0.20.0: la versión instalada se ve en editor, panel y bandeja.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VERSION } from '../src/agent.js';
import { initVersionBadge, setLang, versionTexts } from '../public/js/i18n.js';

setLang('es');
const read = (p) => readFileSync(p, 'utf8');

test('v0.20.0: versionTexts arma badge e instalada/última', () => {
  assert.equal(VERSION, '0.27.2');
  assert.deepEqual(versionTexts({ current: '0.27.2', latest: '0.27.2' }), {
    current: '0.27.2', latest: '0.27.2', badge: 'v0.27.2',
    info: 'Versión instalada: 0.27.2 · Última: 0.27.2',
  });
  // Respaldo /api/health: sin latest, última = instalada.
  assert.equal(versionTexts({ version: VERSION }).info,
    `Versión instalada: ${VERSION} · Última: ${VERSION}`);
  assert.equal(versionTexts(null), null);
});

test('v0.20.0: initVersionBadge lee /api/update y cae a /api/health', async () => {
  const badge = {}, info = {};
  const r = await initVersionBadge({
    api: async (p) => p === '/api/update'
      ? { ok: true, current: VERSION, latest: VERSION } : null,
    badge, info,
  });
  assert.equal(r.badge, `v${VERSION}`);
  assert.equal(badge.textContent, `v${VERSION}`);
  assert.equal(badge.title, `Deck KNJ v${VERSION}`);
  assert.match(info.textContent, new RegExp(`Versión instalada: ${VERSION.replaceAll('.', '\\.')}`));

  const badge2 = {};
  await initVersionBadge({
    api: async (p) => {
      if (p === '/api/update') throw new Error('sin red');
      return { ok: true, version: VERSION };
    },
    badge: badge2,
  });
  assert.equal(badge2.textContent, `v${VERSION}`);
});

test('v0.20.0: UI contiene la versión (editor, panel, bandeja) y coincide con health', () => {
  const editor = read('public/editor.html');
  assert.match(editor, /id="app-version" class="version-badge"/);
  assert.match(editor, /id="update-info"/);
  assert.match(editor, /data-i18n="Actualización"/);
  assert.match(read('public/index.html'), /id="app-version" class="version-badge"/);
  assert.match(read('public/js/editor.js'), /initVersionBadge\(\{ api, badge: \$\('#app-version'\), info: \$\('#update-info'\) \}\)/);
  assert.match(read('public/js/panel.js'), /initVersionBadge\(\{ api, badge: \$\('#app-version'\) \}\)/);
  const tray = read('scripts/tray-windows.ps1');
  assert.match(tray, /ConvertFrom-Json\)\.version/);
  assert.match(tray, /\$tray\.Text = if \(\$version\) \{ "Deck KNJ v\$version" \}/);
  assert.match(tray, /Items\.Add\("Deck KNJ v\$version"\)/);
  // La versión que muestra la UI sale del agente: health y package coinciden.
  assert.equal(JSON.parse(read('package.json')).version, VERSION);
  assert.match(read('src/agent.js'), /\/api\/health'\) return json\(res, 200, \{ ok: true, name: 'Deck KNJ',\s+version: VERSION, demo, pcLevels: PC_LEVELS,/);
});
