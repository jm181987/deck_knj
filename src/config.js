import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isValidWidget } from './widgets.js';

// Configuración del dueño: páginas/widgets del panel + allowlist de acciones.
// Vive en data/config.json (fuera de git). Las acciones SOLO se definen acá,
// editando el archivo en la PC: el panel nunca puede inventar comandos.

let seq = 0;
const wid = () => `w${Date.now().toString(36)}${(seq++).toString(36)}${randomUUID().slice(0, 4)}`;
const W = (type, span = '1x1', props = {}) => ({ id: wid(), type, span, props });

export const TEMPLATES = {
  inicio: () => ({ name: 'Inicio', widgets: [
    W('clock', '2x1'), W('battery'), W('connection'),
    W('shortcut', '1x1', { label: 'KNJ', url: 'https://tuweb.knjpro.site' }),
    W('notes', '2x1'), W('pomodoro'), W('storage', '2x1'),
  ] }),
  // Datos de ESTE dispositivo (el teléfono que usa la app), no del servidor.
  sistema: () => ({ name: 'Este dispositivo', widgets: [
    W('battery', '2x1'), W('connection'), W('storage'),
    W('device-memory', '2x1'), W('screen'), W('device-system'),
  ] }),
  // Opcional y etiquetado: datos del servidor (Coolify) o de la PC del agente.
  servidor: () => ({ name: 'Servidor', widgets: [
    W('cpu', '2x1'), W('ram'), W('disk'),
    W('network', '2x1'), W('system', '2x1'), W('processes', '2x2'),
  ] }),
  control: () => ({ name: 'Control', widgets: [
    W('media', '2x1'),
    W('shortcut', '1x1', { label: 'YouTube', url: 'https://youtube.com' }),
    W('shortcut', '1x1', { label: 'WhatsApp Web', url: 'https://web.whatsapp.com' }),
    W('text', '2x1', { label: 'Deck KNJ', text: 'Sumá botones de acción desde el editor: ejecutan solo lo que vos permitas en data/config.json.' }),
  ] }),
  productividad: () => ({ name: 'Productividad', widgets: [
    W('clock', '2x1'), W('pomodoro'), W('checklist', '2x2'), W('notes', '2x1'),
  ] }),
};

export function defaultConfig() {
  return {
    port: 8766,
    host: '0.0.0.0',
    pages: [TEMPLATES.inicio(), TEMPLATES.sistema(), TEMPLATES.control()],
    // Allowlist de acciones: lo único que el panel puede ejecutar en la PC.
    // type "url": abre la URL en el navegador de la PC.
    // type "app": lanza command + args SIN shell (execFile).
    actions: [
      { id: 'abrir-knj', label: 'Abrir tuweb.knjpro.site', type: 'url', url: 'https://tuweb.knjpro.site' },
      // { id: 'bloc', label: 'Bloc de notas', type: 'app', command: 'notepad.exe', args: [] },
    ],
    // Secretos opcionales para POST /api/webhook/<nombre> (header x-deck-secret).
    // Si un nombre no está acá, el webhook exige token de dispositivo/admin.
    webhookSecrets: {},
  };
}

export function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object') return ['config no es un objeto'];
  if (!Array.isArray(cfg.pages) || cfg.pages.length === 0) errors.push('pages: falta al menos una página');
  for (const [i, page] of (cfg.pages || []).entries()) {
    if (!page || typeof page.name !== 'string' || !page.name.trim()) errors.push(`pages[${i}]: falta name`);
    if (!Array.isArray(page?.widgets)) { errors.push(`pages[${i}]: falta widgets[]`); continue; }
    for (const [j, w] of page.widgets.entries()) {
      if (!isValidWidget(w)) errors.push(`pages[${i}].widgets[${j}]: widget inválido (${w?.type || 'sin tipo'})`);
    }
  }
  for (const [i, a] of (cfg.actions || []).entries()) {
    if (!a?.id || !a?.label) errors.push(`actions[${i}]: falta id/label`);
    if (a?.type === 'url' && !/^https?:\/\//.test(a.url || '')) errors.push(`actions[${i}]: url debe ser http(s)`);
    if (a?.type === 'app' && (typeof a.command !== 'string' || !a.command.trim())) errors.push(`actions[${i}]: falta command`);
    if (a && !['url', 'app'].includes(a.type)) errors.push(`actions[${i}]: type debe ser "url" o "app"`);
  }
  return errors;
}

// En modo público (Coolify) los widgets de sistema viejos mostraban el
// servidor: se reemplazan una sola vez por los de este dispositivo.
const DEVICE_MIGRATION = { cpu: 'device-memory', ram: 'battery', disk: 'storage',
  network: 'connection', system: 'device-system', processes: 'screen' };

export class ConfigStore {
  constructor(dataDir, { publicMode = false } = {}) {
    this.path = join(dataDir, 'config.json');
    mkdirSync(dirname(this.path), { recursive: true });
    if (existsSync(this.path)) {
      this.config = { ...defaultConfig(), ...JSON.parse(readFileSync(this.path, 'utf8')) };
    } else {
      this.config = defaultConfig();
      this.save();
    }
    if (publicMode && !this.config.deviceWidgetsV4) {
      for (const pg of this.config.pages) {
        if (pg.name === 'Sistema') pg.name = 'Este dispositivo';
        for (const w of pg.widgets) if (DEVICE_MIGRATION[w.type]) w.type = DEVICE_MIGRATION[w.type];
      }
      this.config.deviceWidgetsV4 = true;
      this.save();
    }
    this.version = 1; // sube con cada guardado: push en vivo a los paneles
    const errors = validateConfig(this.config);
    if (errors.length) throw new Error(`config.json inválida:\n- ${errors.join('\n- ')}`);
  }
  save() { writeFileSync(this.path, JSON.stringify(this.config, null, 2) + '\n'); }
  // El editor solo puede tocar páginas. Acciones/puerto/secretos quedan
  // como están en el archivo del dueño.
  updatePages(pages) {
    const next = { ...this.config, pages };
    const errors = validateConfig(next);
    if (errors.length) return { ok: false, errors };
    this.config = next;
    this.version += 1;
    this.save();
    return { ok: true, version: this.version };
  }
  publicView() {
    return {
      version: this.version,
      pages: this.config.pages,
      actions: (this.config.actions || []).map(({ id, label }) => ({ id, label })),
    };
  }
}
