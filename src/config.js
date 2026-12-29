import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { sanitizeActivePage } from './active-window.js';
import { writeJsonAtomic } from './robustness.js';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isValidWidget, sanitizeGrid } from './widgets.js';

// Configuración del dueño: páginas/widgets del panel + allowlist de acciones.
// Vive en data/config.json (fuera de git). Las acciones SOLO se definen acá,
// editando el archivo en la PC: el panel nunca puede inventar comandos.

let seq = 0;
const wid = () => `w${Date.now().toString(36)}${(seq++).toString(36)}${randomUUID().slice(0, 4)}`;
const W = (type, span = '1x1', props = {}, appearance = undefined) => ({
  id: wid(), type, span, props, ...(appearance ? { appearance } : {}),
});

// Apariencia (v0.9.0): global, por layout de dispositivo, por página y
// por widget. Valores cerrados; lo inválido se descarta en silencio para
// no romper una config vieja ni un editor a mitad de camino.
export const APPEARANCE_OPTIONS = {
  accent: ['blue', 'violet', 'green', 'amber', 'rose', 'cyan'],
  radius: ['sharp', 'soft', 'round'],
  density: ['compact', 'normal', 'roomy'],
  fontScale: ['small', 'normal', 'large'],
  surface: ['solid', 'glass', 'outline', 'gradient'],
};
export const DEFAULT_APPEARANCE = {
  accent: 'blue', radius: 'soft', density: 'normal',
  fontScale: 'normal', surface: 'solid',
};
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function sanitizeAppearance(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, allowed] of Object.entries(APPEARANCE_OPTIONS)) {
    const value = raw[key];
    if (typeof value !== 'string') continue;
    if (allowed.includes(value)) out[key] = value;
    else if (key === 'accent' && HEX_COLOR.test(value)) out[key] = value.toLowerCase();
  }
  return out;
}

// Copia de páginas con la apariencia (página, widget e items de
// smart-stack) ya sanitizada. No muta la entrada.
export function sanitizePages(pages) {
  if (!Array.isArray(pages)) return pages;
  const cleanWidget = (w) => {
    if (!w || typeof w !== 'object') return w;
    const out = { ...w };
    const appearance = sanitizeAppearance(w.appearance);
    if (Object.keys(appearance).length) out.appearance = appearance;
    else delete out.appearance;
    if (w.type === 'smart-stack' && Array.isArray(w.props?.items)) {
      out.props = { ...w.props, items: w.props.items.map(cleanWidget) };
    }
    return out;
  };
  return pages.map((page) => {
    if (!page || typeof page !== 'object') return page;
    const out = { ...page };
    const appearance = sanitizeAppearance(page.appearance);
    if (Object.keys(appearance).length) out.appearance = appearance;
    else delete out.appearance;
    const grid = sanitizeGrid(page.grid);
    if (grid) out.grid = grid; else delete out.grid;
    if (Array.isArray(page.widgets)) out.widgets = page.widgets.map(cleanWidget);
    return out;
  });
}

// 41 plantillas listas. Aplicar una plantilla agrega una página nueva;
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
    W('media', '2x1'), W('media-play'), W('volume', '2x1'),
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
    W('calculator', '2x2'), W('counter', '1x1', { label: 'Llamadas' }),
    W('shortcut', '1x1', { label: 'Gmail', url: 'https://mail.google.com' }),
  ] }),
  streaming: () => ({ name: 'Streaming',
    grid: { portrait: { cols: 4, rows: 6 }, landscape: { cols: 8, rows: 4 } },
    widgets: [
    W('obs-scene', '4x2'), W('obs-record', '2x1'), W('obs-stream', '2x1'),
    W('obs-mic', '2x1'), W('audio-control', '2x2'),
    W('media', '4x1'),
    W('shortcut', '2x1', { label: 'YouTube', url: 'https://youtube.com' }),
    W('shortcut', '2x1', { label: 'Twitch', url: 'https://twitch.tv' }),
  ] }),
  programador: () => ({ name: 'Programador', widgets: [
    W('cpu', '2x1'), W('ram'), W('processes', '2x2'),
    W('github-repo', '2x1', { repo: 'jm181987/deck_knj' }),
    W('uuid-gen', '2x1'), W('password-gen', '2x1'), W('ping'),
  ] }),
  knj: () => ({ name: 'KNJ', widgets: [
    W('knj-status', '2x2'), W('knj-bots', '2x1'), W('knj-links', '2x1'),
    W('site-status', '1x1', { label: 'tuweb.knjpro.site', url: 'https://tuweb.knjpro.site' }),
    W('clock', '2x1'), W('notes', '2x1'), W('checklist', '2x2'),
  ] }),
  minimal: () => ({ name: 'Minimal', widgets: [
    W('clock', '2x2'), W('battery', '2x1'),
  ] }),
  'reloj-escritorio': () => ({ name: 'Reloj de escritorio', widgets: [
    W('clock', '2x2'), W('date'), W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    W('battery', '2x1'), W('wake-lock'),
  ] }),
  media: () => ({ name: 'Media', widgets: [
    W('media', '2x1'), W('media-play'), W('volume', '2x1'),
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
  // --- v0.9.0: 15 plantillas con los widgets nuevos de la fase 6 ---
  'radio-musica': () => ({ name: 'Radio y música', widgets: [
    W('radio', '2x1', { label: 'SomaFM Groove Salad', url: 'https://ice1.somafm.com/groovesalad-128-mp3' }), W('now-playing', '2x1'),
    W('media', '2x1'), W('volume', '2x1'),
    W('shortcut', '1x1', { label: 'Spotify', url: 'https://open.spotify.com' }),
  ] }),
  noticias: () => ({ name: 'Noticias', widgets: [
    W('rss', '2x2', { label: 'Titulares', url: 'https://feeds.bbci.co.uk/mundo/rss.xml' }),
    W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    W('clock', '2x1'),
    W('external-ping', '1x1', { label: 'KNJ', host: 'tuweb.knjpro.site', port: '443' }),
    W('date'),
  ] }),
  'casa-avanzada': () => ({ name: 'Casa avanzada', widgets: [
    W('ha-status', '2x1'), W('ha-light', '2x1'), W('ha-climate', '2x1'),
    W('ha-switch'), W('ha-scene'),
    W('notification-center', '2x2'), W('mqtt-value'),
    W('smart-stack', '2x2', { items: [
      W('clock', '2x1'),
      W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    ] }),
  ] }),
  'oficina-pro': () => ({ name: 'Oficina pro', widgets: [
    W('smart-stack', '2x2', { items: [W('clock', '2x1'), W('date')] }),
    W('notification-center', '2x2'), W('calendar', '2x2'),
    W('notes', '2x1'), W('counter', '1x1', { label: 'Llamadas' }),
    W('shortcut', '1x1', { label: 'Gmail', url: 'https://mail.google.com' }),
  ] }),
  gaming: () => ({ name: 'Gaming', appearance: { accent: 'violet', surface: 'gradient' }, widgets: [
    W('cpu', '2x1'), W('gpu', '2x1'), W('ram'), W('temperature'),
    W('process-control', '2x2'), W('key-combo', '2x1', { label: 'Atajo de teclado' }),
    W('traffic'), W('now-playing', '2x1'),
  ] }),
  estudio: () => ({ name: 'Estudio', widgets: [
    W('pomodoro', '2x1'), W('checklist', '2x2'), W('notes', '2x1'),
    W('timer', '1x1', { minutes: '15' }),
    W('smart-stack', '2x2', { items: [W('clock', '2x1'), W('year-progress', '2x1')] }),
    W('wake-lock'),
  ] }),
  'salud-habitos': () => ({ name: 'Salud y hábitos', appearance: { accent: 'green' }, widgets: [
    W('habits', '2x2', { items: 'Entrenar,Leer,Sin azúcar' }),
    W('counter', '1x1', { label: 'Vasos de agua' }),
    W('timer', '1x1', { minutes: '20' }),
    W('checklist', '2x2'), W('clock', '2x1'),
    W('prayer-times', '2x2', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508', method: '3' }),
  ] }),
  finanzas: () => ({ name: 'Finanzas', widgets: [
    W('fx', '1x1', { from: 'USD', to: 'UYU' }),
    W('fx', '1x1', { from: 'USD', to: 'BRL' }),
    W('crypto', '1x1', { coin: 'bitcoin' }),
    W('crypto', '1x1', { coin: 'ethereum' }),
    W('calculator', '2x2'),
    W('rss', '2x2', { label: 'Economía', url: 'https://feeds.bbci.co.uk/mundo/rss.xml' }),
  ] }),
  'desarrollador-pro': () => ({ name: 'Desarrollador pro', widgets: [
    W('github-ci', '2x2', { repo: 'jm181987/deck_knj' }),
    W('github-reviews', '2x2', { repo: 'jm181987/deck_knj' }),
    W('github-repo', '2x1', { repo: 'jm181987/deck_knj' }),
    W('processes', '2x2'), W('process-control', '2x2'),
    W('external-ping', '1x1', { label: 'GitHub', host: 'github.com', port: '443' }),
    W('uuid-gen', '2x1'),
  ] }),
  'knj-ventas': () => ({ name: 'KNJ ventas', widgets: [
    W('knj-bots', '2x1'), W('knj-links', '2x1'),
    W('notification-center', '2x2'),
    W('counter', '1x1', { label: 'Consultas' }),
    W('site-status', '1x1', { label: 'tuweb.knjpro.site', url: 'https://tuweb.knjpro.site' }),
    W('checklist', '2x2'), W('notes', '2x1'),
  ] }),
  'knj-soporte': () => ({ name: 'KNJ soporte', widgets: [
    W('knj-ai-status', '2x1'), W('notification-center', '2x2'),
    W('automation-history', '2x2'),
    W('external-ping', '1x1', { label: 'Bots KNJ', host: 'bots.knjpro.site', port: '443' }),
    W('automation-status', '2x1'), W('notes', '2x1'),
  ] }),
  'servidor-pro': () => ({ name: 'Servidor pro', widgets: [
    W('history-chart', '2x2', { metric: 'cpu' }),
    W('cpu', '2x1'), W('ram'), W('disk'),
    W('processes', '2x2'), W('process-control', '2x2'),
    W('network', '2x1'),
    W('external-ping', '1x1', { label: 'KNJ', host: 'tuweb.knjpro.site', port: '443' }),
    W('uptime'),
  ] }),
  'viaje-pro': () => ({ name: 'Viaje pro', widgets: [
    W('geolocation', '2x1'),
    W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    W('prayer-times', '2x2', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508', method: '3' }),
    W('fx', '1x1', { from: 'USD', to: 'BRL' }),
    W('converter', '2x1'), W('battery'), W('connection'),
    W('external-ping', '1x1', { label: 'KNJ', host: 'tuweb.knjpro.site', port: '443' }),
  ] }),
  familia: () => ({ name: 'Familia', appearance: { accent: 'amber', radius: 'round' }, widgets: [
    W('smart-stack', '2x2', { items: [
      W('clock', '2x1'),
      W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
      W('calendar', '2x2'),
    ] }),
    W('checklist', '2x2'), W('notes', '2x1'),
    W('notification-center', '2x2'), W('ha-light', '2x1'),
    W('shortcut', '1x1', { label: 'WhatsApp Web', url: 'https://web.whatsapp.com' }),
  ] }),
  'minimal-pro': () => ({ name: 'Minimal pro', appearance: { density: 'roomy', surface: 'outline' }, widgets: [
    W('smart-stack', '2x2', { items: [
      W('clock', '2x1', {}, { fontScale: 'large' }),
      W('battery', '2x1'),
      W('weather', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    ] }),
    W('battery', '2x1'),
  ] }),
  'vida-diaria': () => ({ name: 'Vida diaria', widgets: [
    W('sun-times', '2x1', { label: 'Rivera', lat: '-30.9053', lon: '-55.5508' }),
    W('water-intake'), W('steps-manual'), W('breathing'),
    W('shopping-list', '2x2'), W('expenses-today', '2x2'),
    W('moon-phase'), W('day-progress', '2x1'),
  ] }),
  'herramientas-pro': () => ({ name: 'Herramientas pro', widgets: [
    W('text-transform', '2x2'), W('json-formatter', '2x2'),
    W('morse-code', '2x2'), W('ai-token-estimator', '2x2'),
    W('text-snippets', '2x2'), W('panel-clipboard', '2x2'),
  ] }),
  'red-y-datos': () => ({ name: 'Red y datos', widgets: [
    W('public-ip'), W('network-quality', '2x1'),
    W('dns-lookup', '2x2', { name: 'knjpro.site', type: 'A' }),
    W('domain-rdap', '2x1', { domain: 'knjpro.site' }),
    W('certificate-expiry', '2x1', { domain: 'knjpro.site' }),
    W('listening-ports', '2x2'), W('network-interfaces', '2x2'),
  ] }),
  // v0.27.0: rendimiento estilo captura (4 tarjetas en vivo).
  rendimiento: () => ({ name: 'Rendimiento',
    grid: { portrait: { cols: 4, rows: 8 }, landscape: { cols: 8, rows: 4 } },
    widgets: [
    W('perf-processor', '4x2'), W('perf-graphics', '4x2'),
    W('perf-memory', '4x2'), W('perf-network', '4x2'),
  ] }),
  'obs-pro': () => ({ name: 'OBS pro', widgets: [
    W('obs-status', '2x1'), W('obs-scene', '2x2'),
    W('obs-transition', '2x1'), W('obs-source-mute', '2x2'),
    W('obs-stats', '2x2'), W('obs-record'), W('obs-stream'),
  ] }),

};

export const TEMPLATE_META = [
  ['rendimiento', 'Rendimiento', 'PROCESSOR, GRAPHICS, MEMORY y NETWORK en vivo, estilo captura. CPU GPU performance.'],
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
  ['radio-musica', 'Radio y música', 'Radio, ahora suena, media y volumen.'],
  ['noticias', 'Noticias', 'Titulares, clima y estado de sitios.'],
  ['casa-avanzada', 'Casa avanzada', 'Home Assistant, avisos y pila inteligente.'],
  ['oficina-pro', 'Oficina pro', 'Avisos, calendario, tareas y notas.'],
  ['gaming', 'Gaming', 'CPU, GPU, procesos y atajos de teclado de la PC.'],
  ['estudio', 'Estudio', 'Pomodoro, tareas, notas y progreso del año.'],
  ['salud-habitos', 'Salud y hábitos', 'Hábitos, agua, temporizador y horarios del sol.'],
  ['finanzas', 'Finanzas', 'Cotizaciones, cripto, calculadora y economía.'],
  ['desarrollador-pro', 'Desarrollador pro', 'CI y revisiones de GitHub, procesos y ping.'],
  ['knj-ventas', 'KNJ ventas', 'Bots, avisos, consultas y tareas de venta.'],
  ['knj-soporte', 'KNJ soporte', 'IA de KNJ, avisos, historial y estado de bots.'],
  ['servidor-pro', 'Servidor pro', 'Histórico, CPU, procesos y red del servidor.'],
  ['viaje-pro', 'Viaje pro', 'Ubicación, clima, horarios del sol y cotización.'],
  ['familia', 'Familia', 'Pila con reloj y clima, tareas, notas y avisos.'],
  ['minimal-pro', 'Minimal pro', 'Una pila inteligente y batería, nada más.'],
  ['vida-diaria', 'Vida diaria', 'Agua, pasos, respiración, compras y gastos.'],
  ['herramientas-pro', 'Herramientas pro', 'Texto, JSON, Morse, tokens y atajos.'],
  ['red-y-datos', 'Red y datos', 'IP, DNS, dominio, certificado y puertos.'],
  ['obs-pro', 'OBS pro', 'Estado, escenas, transición, fuentes y rendimiento OBS.'],
].map(([id, name, description]) => ({ id, name, description }));

export function defaultConfig() {
  return {
    port: 8766,
    host: '0.0.0.0',
    pages: [TEMPLATES.inicio(), TEMPLATES.sistema(), TEMPLATES.control()],
    // Apariencia global del panel (v0.9.0). Cada teléfono puede tener su
    // propio layout en deviceLayouts: { [deviceId]: { pages, appearance? } }.
    // Sin layout propio, el teléfono usa pages + esta apariencia.
    appearance: { ...DEFAULT_APPEARANCE },
    deviceLayouts: {},
    // Control de procesos (solo agente local): nombres exactos que el
    // panel puede terminar/suspender. Vacío = ninguno. Ej. ["chrome"].
    processControl: { allowNames: [] },
    // Combinaciones de teclas (solo agente local), definidas por el dueño.
    // Ej. { id: "captura", label: "Captura", keys: ["ctrl", "shift", "s"] }.
    keyCombos: [],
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
    // Cambio automático de página por ventana activa (v0.20.0).
    activePage: { enabled: false, rules: [] },
  };
}

// Un smart-stack válido: props.items es un array de widgets válidos
// {id,type,span,props,appearance}, sin stacks anidados. Se chequea acá
// además de isValidWidget (registro) para que el contrato se cumpla
// aunque el registro afloje su validación.
function isValidStackItems(w) {
  const items = w?.props?.items;
  return Array.isArray(items)
    && items.every((item) => item?.type !== 'smart-stack' && isValidWidget(item));
}

function validatePages(pages, prefix, errors) {
  if (!Array.isArray(pages) || pages.length === 0) {
    errors.push(`${prefix}: falta al menos una página`);
    return;
  }
  for (const [i, page] of pages.entries()) {
    if (!page || typeof page.name !== 'string' || !page.name.trim()) {
      errors.push(`${prefix}[${i}]: falta name`);
    }
    if (!Array.isArray(page?.widgets)) {
      errors.push(`${prefix}[${i}]: falta widgets[]`);
      continue;
    }
    for (const [j, w] of page.widgets.entries()) {
      if (!isValidWidget(w) || (w?.type === 'smart-stack' && !isValidStackItems(w))) {
        errors.push(`${prefix}[${i}].widgets[${j}]: widget inválido (${w?.type || 'sin tipo'})`);
      }
    }
  }
}

export function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object') return ['config no es un objeto'];
  validatePages(cfg.pages, 'pages', errors);
  // Layouts por teléfono: mismas reglas que el compartido. La apariencia
  // inválida no es error: se descarta al sanitizar (config vieja intacta).
  if (cfg.deviceLayouts !== undefined
      && (!cfg.deviceLayouts || typeof cfg.deviceLayouts !== 'object'
        || Array.isArray(cfg.deviceLayouts))) {
    errors.push('deviceLayouts: debe ser un objeto { [deviceId]: { pages } }');
  } else {
    for (const [deviceId, layout] of Object.entries(cfg.deviceLayouts || {})) {
      if (!layout || typeof layout !== 'object') {
        errors.push(`deviceLayouts.${deviceId}: debe ser un objeto { pages }`);
        continue;
      }
      validatePages(layout.pages, `deviceLayouts.${deviceId}.pages`, errors);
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

// Copia profunda de páginas con ids de widget nuevos: el layout propio
// de cada teléfono/persona no comparte ids (ni datos locales atados a
// ellos) con el compartido ni con otro teléfono.
export function clonePagesWithFreshIds(pages) {
  const cloneWidget = (w) => {
    const out = JSON.parse(JSON.stringify(w));
    out.id = wid();
    if (out.type === 'smart-stack' && Array.isArray(out.props?.items)) {
      out.props.items = out.props.items.map(cloneWidget);
    }
    return out;
  };
  return sanitizePages((pages || []).map((page) => ({
    ...JSON.parse(JSON.stringify(page)),
    widgets: (page.widgets || []).map(cloneWidget),
  })));
}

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
    this.normalize();
    if (publicMode && !this.config.deviceWidgetsV4) {
      const pageSets = [this.config.pages,
        ...Object.values(this.config.deviceLayouts).map((l) => l.pages)];
      for (const pages of pageSets) {
        for (const pg of pages || []) {
          if (pg.name === 'Sistema') pg.name = 'Este dispositivo';
          for (const w of pg.widgets || []) {
            if (DEVICE_MIGRATION[w.type]) w.type = DEVICE_MIGRATION[w.type];
          }
        }
      }
      this.config.deviceWidgetsV4 = true;
      this.save();
    }
    this.version = 1; // sube con cada guardado: push en vivo a los paneles
    const errors = validateConfig(this.config);
    if (errors.length) throw new Error(`config.json inválida:\n- ${errors.join('\n- ')}`);
  }
  // Apariencia siempre sanitizada en memoria/disco; layouts con forma
  // sana. Lo inválido se descarta, nunca rompe el arranque por apariencia.
  normalize() {
    const cfg = this.config;
    cfg.appearance = { ...DEFAULT_APPEARANCE, ...sanitizeAppearance(cfg.appearance) };
    if (!cfg.deviceLayouts || typeof cfg.deviceLayouts !== 'object'
        || Array.isArray(cfg.deviceLayouts)) cfg.deviceLayouts = {};
    for (const [deviceId, layout] of Object.entries(cfg.deviceLayouts)) {
      if (!layout || typeof layout !== 'object' || !Array.isArray(layout.pages)) {
        delete cfg.deviceLayouts[deviceId];
        continue;
      }
      layout.pages = sanitizePages(layout.pages);
      const appearance = sanitizeAppearance(layout.appearance);
      if (Object.keys(appearance).length) layout.appearance = appearance;
      else delete layout.appearance;
    }
    if (Array.isArray(cfg.pages)) cfg.pages = sanitizePages(cfg.pages);
  }
  save() { writeJsonAtomic(this.path, this.config); }
  reload() {
    if (existsSync(this.path)) {
      this.config = { ...defaultConfig(), ...JSON.parse(readFileSync(this.path, 'utf8')) };
    }
    this.normalize();
    const errors = validateConfig(this.config);
    if (errors.length) throw new Error(`config.json inválida:\n- ${errors.join('\n- ')}`);
    this.version += 1;
    return this.version;
  }

  layoutIds() { return Object.keys(this.config.deviceLayouts || {}); }
  hasOwnLayout(deviceId) {
    return Boolean(deviceId && this.config.deviceLayouts?.[deviceId]);
  }
  // Layout efectivo para un destino: 'shared' o 'device:<id>'. Un
  // dispositivo sin layout propio recibe el compartido (hasOwnLayout
  // false) pero identificado como suyo, para que el editor sepa dónde
  // guardaría. La apariencia devuelta es la efectiva (propia sobre global).
  getLayout(layout = 'shared') {
    const globalAppearance = { ...DEFAULT_APPEARANCE,
      ...sanitizeAppearance(this.config.appearance) };
    if (layout === 'shared' || !layout) {
      return {
        layout: 'shared', deviceId: null, hasOwnLayout: false,
        pages: sanitizePages(this.config.pages), appearance: globalAppearance,
      };
    }
    const deviceId = String(layout).startsWith('device:')
      ? String(layout).slice('device:'.length) : null;
    const own = deviceId ? this.config.deviceLayouts?.[deviceId] : null;
    return {
      layout: `device:${deviceId}`, deviceId, hasOwnLayout: Boolean(own),
      pages: sanitizePages(own?.pages || this.config.pages),
      appearance: { ...globalAppearance, ...sanitizeAppearance(own?.appearance) },
    };
  }
  // El editor solo puede tocar páginas y apariencia del layout elegido.
  // Acciones/puerto/secretos quedan como están en el archivo del dueño.
  // appearance omitida = se conserva la del layout; appearance presente
  // (aunque sea {}) reemplaza, ya sanitizada.
  updateLayout(layout, { pages, appearance } = {}) {
    const cleanPages = sanitizePages(pages);
    let next;
    if (!layout || layout === 'shared') {
      next = { ...this.config, pages: cleanPages };
      if (appearance !== undefined) {
        next.appearance = { ...DEFAULT_APPEARANCE, ...sanitizeAppearance(appearance) };
      }
    } else if (String(layout).startsWith('device:')) {
      const deviceId = String(layout).slice('device:'.length);
      if (!deviceId) return { ok: false, errors: ['layout: falta el id del dispositivo'] };
      const own = { ...(this.config.deviceLayouts?.[deviceId] || {}), pages: cleanPages };
      if (appearance !== undefined) {
        const clean = sanitizeAppearance(appearance);
        if (Object.keys(clean).length) own.appearance = clean;
        else delete own.appearance;
      }
      next = { ...this.config,
        deviceLayouts: { ...this.config.deviceLayouts, [deviceId]: own } };
    } else {
      return { ok: false, errors: [`layout desconocido: ${layout}`] };
    }
    const errors = validateConfig(next);
    if (errors.length) return { ok: false, errors };
    this.config = next;
    this.version += 1;
    this.save();
    const view = this.getLayout(layout || 'shared');
    return { ok: true, version: this.version, layout: view.layout,
      deviceId: view.deviceId, hasOwnLayout: view.hasOwnLayout };
  }
  updatePages(pages, appearance = undefined) {
    return this.updateLayout('shared', { pages, appearance });
  }
  // Borra el layout propio: el teléfono vuelve al compartido.
  deleteLayout(deviceId) {
    if (!this.hasOwnLayout(deviceId)) return false;
    const deviceLayouts = { ...this.config.deviceLayouts };
    delete deviceLayouts[deviceId];
    this.config = { ...this.config, deviceLayouts };
    this.version += 1;
    this.save();
    return true;
  }
  // Al emparejar, cada teléfono arranca con SU layout: copia inicial del
  // compartido y después independiente. Si ya tenía uno, no se pisa.
  ensureDeviceLayout(deviceId) {
    if (!deviceId || this.hasOwnLayout(deviceId)) return false;
    this.config = {
      ...this.config,
      deviceLayouts: {
        ...this.config.deviceLayouts,
        [deviceId]: {
          pages: clonePagesWithFreshIds(this.config.pages),
          // sin appearance propia: hereda la global hasta editarla
        },
      },
    };
    this.version += 1;
    this.save();
    return true;
  }
  activePage() { return sanitizeActivePage(this.config.activePage); }
  setActivePage(raw) {
    this.config = { ...this.config, activePage: sanitizeActivePage(raw) };
    this.version += 1;
    this.save();
    return this.activePage();
  }
  onboarding() {
    const raw = this.config.onboarding || {};
    return {
      completedAt: raw.completedAt || null,
      templateId: raw.templateId || null,
      templateChosenAt: raw.templateChosenAt || null,
    };
  }
  setOnboarding(patch = {}) {
    const next = { ...this.onboarding() };
    if (patch.completed === true) next.completedAt = new Date().toISOString();
    if (patch.completed === false) next.completedAt = null;
    if (patch.templateId !== undefined) {
      next.templateId = patch.templateId ? String(patch.templateId).slice(0, 60) : null;
      next.templateChosenAt = next.templateId ? new Date().toISOString() : null;
    }
    this.config = { ...this.config, onboarding: next };
    this.version += 1;
    this.save();
    return this.onboarding();
  }
  // Export portable de MI configuración: layout + apariencia + perfil.
  // Nunca tokens, secretos, acciones con comandos ni claves.
  exportLayout(layout = 'shared', profile = null) {
    const view = this.getLayout(layout);
    return {
      format: 'deck-knj-config',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      layout: view.layout,
      profile: profile || null,
      appearance: view.appearance,
      pages: clonePagesWithFreshIds(view.pages),
    };
  }
  importLayout(layout, data) {
    if (!data || data.format !== 'deck-knj-config' || !Array.isArray(data.pages)) {
      return { ok: false, errors: ['Archivo no reconocido: se espera un export de Deck KNJ (deck-knj-config).'] };
    }
    if (Number(data.formatVersion || 1) > 1) {
      return { ok: false, errors: ['El archivo es de una versión más nueva de Deck KNJ. Actualizá primero.'] };
    }
    return this.updateLayout(layout, {
      pages: clonePagesWithFreshIds(data.pages),
      appearance: data.appearance || {},
    });
  }
  publicView(layout = 'shared') {
    const view = this.getLayout(layout);
    return {
      version: this.version,
      layout: view.layout,
      deviceId: view.deviceId,
      hasOwnLayout: view.hasOwnLayout,
      pages: view.pages,
      appearance: view.appearance,
      actions: (this.config.actions || []).map(({ id, label }) => ({ id, label })),
    };
  }
}
