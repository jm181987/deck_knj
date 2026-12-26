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

// 21 plantillas listas. Aplicar una plantilla agrega una página nueva;
// si ya existe una con ese nombre, el editor avisa antes de reemplazar.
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
    W('ping'), W('orientation'),
  ] }),
  // Opcional y etiquetado: datos del servidor (Coolify) o de la PC del agente.
  servidor: () => ({ name: 'Servidor', widgets: [
    W('cpu', '2x1'), W('ram'), W('disk'),
    W('network', '2x1'), W('system', '2x1'), W('processes', '2x2'),
  ] }),
  'esta-pc': () => ({ name: 'Esta PC', widgets: [
    W('cpu', '2x1'), W('ram'), W('temperature'),
    W('gpu', '2x1'), W('disk'), W('traffic'),
    W('media', '2x1'), W('top-process', '2x1'),
  ] }),
  control: () => ({ name: 'Control', widgets: [
    W('media', '2x1'), W('media-play'), W('volume'),
    W('shortcut', '1x1', { label: 'YouTube', url: 'https://youtube.com' }),
    W('shortcut', '1x1', { label: 'WhatsApp Web', url: 'https://web.whatsapp.com' }),
    W('fullscreen'), W('vibrate'),
  ] }),
  productividad: () => ({ name: 'Productividad', widgets: [
    W('clock', '2x1'), W('pomodoro'), W('checklist', '2x2'), W('notes', '2x1'),
  ] }),
  'clima-tiempo': () => ({ name: 'Clima y tiempo', widgets: [
    W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    W('clock', '2x1'), W('date'), W('calendar', '2x2'),
    W('world-clock', '1x1', { label: 'Madrid', timezone: 'Europe/Madrid' }),
    W('year-progress', '2x1'),
  ] }),
  oficina: () => ({ name: 'Oficina', widgets: [
    W('clock', '2x1'), W('checklist', '2x2'), W('notes', '2x1'),
    W('calculator', '2x1'), W('counter', '1x1', { label: 'Llamadas' }),
    W('shortcut', '1x1', { label: 'Gmail', url: 'https://mail.google.com' }),
  ] }),
  streaming: () => ({ name: 'Streaming', widgets: [
    W('media', '2x1'), W('media-play'), W('volume'),
    W('shortcut', '1x1', { label: 'YouTube', url: 'https://youtube.com' }),
    W('shortcut', '1x1', { label: 'Twitch', url: 'https://twitch.tv' }),
    W('cpu', '2x1'), W('traffic'),
  ] }),
  programador: () => ({ name: 'Programador', widgets: [
    W('cpu', '2x1'), W('ram'), W('processes', '2x2'),
    W('github-repo', '2x1', { repo: 'jm181987/deck_knj' }),
    W('uuid-gen', '2x1'), W('password-gen', '2x1'), W('ping'),
  ] }),
  knj: () => ({ name: 'KNJ', widgets: [
    W('knj-bots', '2x1'), W('knj-links', '2x1'),
    W('site-status', '1x1', { label: 'tuweb.knjpro.site', url: 'https://tuweb.knjpro.site' }),
    W('clock', '2x1'), W('notes', '2x1'), W('checklist', '2x2'),
  ] }),
  minimal: () => ({ name: 'Minimal', widgets: [
    W('clock', '2x2'), W('battery', '2x1'),
  ] }),
  'reloj-escritorio': () => ({ name: 'Reloj de escritorio', widgets: [
    W('clock', '2x2'), W('date'), W('weather', '1x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    W('battery', '2x1'), W('wake-lock'),
  ] }),
  media: () => ({ name: 'Media', widgets: [
    W('media', '2x1'), W('media-play'), W('volume'),
    W('shortcut', '1x1', { label: 'YouTube', url: 'https://youtube.com' }),
    W('shortcut', '1x1', { label: 'Spotify', url: 'https://open.spotify.com' }),
  ] }),
  'web-datos': () => ({ name: 'Web y datos', widgets: [
    W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    W('crypto', '1x1', { coin: 'bitcoin' }),
    W('fx', '1x1', { from: 'USD', to: 'UYU' }),
    W('rss', '2x2', { label: 'Titulares', url: 'https://feeds.bbci.co.uk/mundo/rss.xml' }),
    W('site-status', '1x1', { label: 'KNJ', url: 'https://tuweb.knjpro.site' }),
  ] }),
  foco: () => ({ name: 'Foco', widgets: [
    W('pomodoro', '2x1'), W('timer', '1x1', { minutes: '10' }),
    W('habits', '2x2', { items: 'Entrenar,Leer,Sin azúcar' }),
    W('notes', '2x1'), W('wake-lock'),
  ] }),
  viaje: () => ({ name: 'Viaje', widgets: [
    W('geolocation', '2x1'), W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    W('fx', '1x1', { from: 'USD', to: 'BRL' }),
    W('converter', '2x1'), W('battery'), W('connection'),
  ] }),
  ia: () => ({ name: 'IA', widgets: [
    W('ai-chat', '2x2', { provider: 'principal' }),
    W('ai-usage', '2x1', { provider: 'principal' }),
    W('ai-status', '2x1'), W('ai-approvals', '2x2'),
    W('ai-sessions', '2x2'),
  ] }),
  casa: () => ({ name: 'Casa', widgets: [
    W('ha-status', '2x1'), W('ha-switch'), W('ha-light', '2x1'),
    W('ha-climate', '2x1'), W('ha-scene'), W('mqtt-value'),
    W('clock', '2x1'), W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
  ] }),
  automatizacion: () => ({ name: 'Automatización', widgets: [
    W('automation-status', '2x1'), W('notifications', '2x2'),
    W('automation-history', '2x2'), W('mqtt-status', '2x1'),
    W('ai-approvals', '2x2'),
  ] }),
  noche: () => ({ name: 'Noche', widgets: [
    W('clock', '2x2'), W('torch'), W('vibrate'),
    W('timer', '1x1', { minutes: '30' }), W('battery', '2x1'),
  ] }),
};

export const TEMPLATE_META = [
  ['inicio', 'Inicio', 'Reloj, batería, conexión y notas para arrancar.'],
  ['sistema', 'Este dispositivo', 'Datos del teléfono que usa la app.'],
  ['esta-pc', 'Esta PC', 'CPU, RAM, GPU, disco y media de tu PC.'],
  ['servidor', 'Servidor', 'Datos del servidor o de la PC del agente.'],
  ['control', 'Control', 'Media, volumen y atajos.'],
  ['productividad', 'Productividad', 'Pomodoro, tareas y notas.'],
  ['clima-tiempo', 'Clima y tiempo', 'Clima, calendario y hora mundial.'],
  ['oficina', 'Oficina', 'Tareas, notas, calculadora y contador.'],
  ['streaming', 'Streaming', 'Media y estado de la PC para transmitir.'],
  ['programador', 'Programador', 'Procesos, GitHub, UUID y contraseñas.'],
  ['knj', 'KNJ', 'Bots KNJ, accesos y estado del sitio.'],
  ['minimal', 'Minimal', 'Solo reloj grande y batería.'],
  ['reloj-escritorio', 'Reloj de escritorio', 'Teléfono viejo como reloj de mesa.'],
  ['media', 'Media', 'Controles de reproducción y volumen.'],
  ['web-datos', 'Web y datos', 'Clima, cripto, cotización y titulares.'],
  ['foco', 'Foco', 'Pomodoro, hábitos y temporizador.'],
  ['viaje', 'Viaje', 'Ubicación, clima, cotización y conversor.'],
  ['ia', 'IA', 'Chat, cuota, estado, sesiones y aprobaciones de IA.'],
  ['casa', 'Casa', 'Home Assistant y MQTT: luces, interruptores y clima.'],
  ['automatizacion', 'Automatización', 'Reglas, notificaciones, historial y aprobaciones.'],
  ['noche', 'Noche', 'Reloj, linterna y temporizador.'],
].map(([id, name, description]) => ({ id, name, description }));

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
