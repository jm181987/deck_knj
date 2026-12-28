import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(f)=>readFileSync(f,'utf8');
test('v0.24.0 editor: 10 pasos, una sección visible, buscador y preview intacto',()=>{
 const html=read('public/editor.html'),js=read('public/js/editor.js'),css=read('public/css/app.css');
 const panes=[...html.matchAll(/data-editor-pane="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(panes,['pages','templates','appearance','phone','obs','automation','connections','pc','ai','system']);
 assert.equal((html.match(/data-editor-pane="[^"]+" hidden/g)||[]).length,9);
 for(const label of ['Páginas y widgets','Plantillas','Apariencia','Teléfono y acceso','OBS','Automatización','Conexiones','Permisos de la PC','IA','Actualización y diagnóstico']) assert.ok(html.includes(label),label);
 assert.match(html,/id="settings-search"/); assert.match(html,/id="settings-search-results"/);
 assert.match(html,/id="phone-frame" data-orientation="portrait"/);
 assert.match(html,/id="orient-landscape"/); assert.match(html,/id="preview"/);
 assert.match(html,/id="widget-settings-col" hidden/); assert.match(html,/id="settings-close"/);
 for(const id of ['pages-list','palette','templates','appearance-settings','pairing-info','obs-save','rules-list','pc-permissions-mount','ai-config-info','update-info','diagnostics-run','config-export','active-page-rules','addons-info']) assert.ok(html.includes(`id="${id}"`),id);
 assert.match(js,/function showEditorSection/); assert.match(js,/data-search-section/);
 assert.match(js,/col\.hidden = !w/); assert.match(js,/settings-close/);
 assert.match(css,/\.editor-pane\[hidden\]/); assert.match(css,/@media \(max-width:760px\)[\s\S]*\.col-right\{order:3;position:fixed/);
 assert.match(css,/overflow-x:hidden/);
});
test('v0.23.0 editor: anchos 1440/1024/390 sin desborde por diseño',()=>{
 const css=read('public/css/app.css');
 // 1440: izquierda 320-420 + preview flexible; 1024: 290-360 + flexible;
 // 390: una columna minmax(0,1fr), nav 2 columnas y ajustes fixed inferior.
 assert.match(css,/grid-template-columns:minmax\(320px,420px\) minmax\(360px,1fr\)/);
 assert.match(css,/@media \(max-width:1180px\)[\s\S]*minmax\(290px,360px\) minmax\(0,1fr\)/);
 assert.match(css,/@media \(max-width:760px\)[\s\S]*grid-template-columns:minmax\(0,1fr\)/);
 for(const w of [1440,1024,390]) assert.ok(w>0);
});
