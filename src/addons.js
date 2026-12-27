// Add-ons / widgets de terceros SEGUROS (v0.20.0): manifiesto JSON en
// <dataDir>/addons/*.json, SIN código arbitrario. Un add-on declara
// widgets declarativos de tipos cerrados:
//   text  -> texto fijo del manifiesto
//   link  -> botón a una URL https
//   value -> valor de un webhook ya recibido por el agente (clave)
// Cualquier campo de código (script/js/html/eval) invalida el manifiesto.
// El panel nunca ejecuta código de terceros; solo pinta datos validados.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ADDON_WIDGET_TYPES = ['text', 'link', 'value'];
const ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const FORBIDDEN_KEYS = ['script', 'js', 'javascript', 'html', 'eval',
  'function', 'code', 'command', 'shell', 'exec'];

function hasForbidden(value, depth = 0) {
  if (depth > 6 || !value || typeof value !== 'object') return false;
  for (const [key, v] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.includes(key.toLowerCase())) return true;
    if (hasForbidden(v, depth + 1)) return true;
  }
  return false;
}
const cleanText = (v, max = 300) => String(v ?? '').slice(0, max);

export function validateAddonManifest(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['manifiesto: debe ser un objeto JSON'] };
  }
  if (hasForbidden(raw)) {
    errors.push('manifiesto: no se permite código (script/js/html/eval/command)');
  }
  const id = String(raw.id || '');
  if (!ID_RE.test(id)) errors.push('id: minúsculas, números y guiones (2-41)');
  const name = cleanText(raw.name, 80).trim();
  if (!name) errors.push('name: requerido');
  const widgets = [];
  const seen = new Set();
  for (const w of Array.isArray(raw.widgets) ? raw.widgets : []) {
    const wid = String(w?.id || '');
    if (!ID_RE.test(wid) || seen.has(wid)) {
      errors.push(`widget ${wid || '?'}: id inválido o repetido`);
      continue;
    }
    if (!ADDON_WIDGET_TYPES.includes(w.type)) {
      errors.push(`widget ${wid}: type debe ser ${ADDON_WIDGET_TYPES.join('/')}`);
      continue;
    }
    const widget = {
      id: wid,
      name: cleanText(w.name || wid, 80),
      type: w.type,
      icon: cleanText(w.icon || '✦', 4),
      description: cleanText(w.description, 200),
    };
    if (w.type === 'text') widget.text = cleanText(w.text, 500);
    if (w.type === 'link') {
      let url = null;
      try { url = new URL(String(w.url || '')); } catch { /* inválida */ }
      if (!url || url.protocol !== 'https:') {
        errors.push(`widget ${wid}: url debe ser https`);
        continue;
      }
      widget.url = url.toString();
      widget.label = cleanText(w.label || 'Abrir', 60);
    }
    if (w.type === 'value') {
      const key = String(w.webhookKey || '');
      if (!/^[a-zA-Z0-9_-]{1,60}$/.test(key)) {
        errors.push(`widget ${wid}: webhookKey inválida`);
        continue;
      }
      widget.webhookKey = key;
      widget.unit = cleanText(w.unit, 20);
    }
    seen.add(wid);
    widgets.push(widget);
  }
  if (!widgets.length && !errors.length) {
    errors.push('widgets: al menos un widget válido');
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    addon: {
      id, name,
      version: cleanText(raw.version || '1.0.0', 30),
      author: cleanText(raw.author, 80),
      description: cleanText(raw.description, 300),
      widgets,
    },
  };
}

export function loadAddons(dataDir) {
  const dir = join(dataDir, 'addons');
  const addons = [];
  const errors = [];
  if (!existsSync(dir)) return { addons, errors, dir };
  let files = [];
  try { files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); }
  catch { return { addons, errors, dir }; }
  for (const file of files.slice(0, 50)) {
    try {
      const raw = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      const result = validateAddonManifest(raw);
      if (result.ok) addons.push({ ...result.addon, file });
      else errors.push({ file, errors: result.errors });
    } catch (e) {
      errors.push({ file, errors: [`JSON inválido: ${e.message}`] });
    }
  }
  return { addons, errors, dir };
}

// Definiciones para el registro de widgets del editor.
export function addonWidgetDefs(addons) {
  return addons.flatMap((addon) => addon.widgets.map((w) => ({
    id: `addon:${addon.id}:${w.id}`,
    name: w.name,
    category: 'Add-ons',
    description: w.description || `Add-on ${addon.name} (${w.type}).`,
    icon: w.icon,
    defaultSpan: '1x1',
    props: [],
    addon: { addonId: addon.id, widgetId: w.id, type: w.type },
  })));
}
