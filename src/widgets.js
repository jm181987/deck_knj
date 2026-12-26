// Registro de widgets de Deck KNJ.
//
// Para agregar un widget nuevo:
//   1. Sumá su definición acá (id, nombre, descripción, props editables).
//   2. Sumá su render en public/js/widgets.js con el mismo id.
//   3. Si necesita datos nuevos del agente, exponelos en src/stats.js
//      (o en una ruta nueva de src/agent.js) y leelos desde el render.
// El editor y la validación de config se arman solos desde este registro.

export const WIDGETS = [
  { id: 'clock',     name: 'Reloj y fecha',      description: 'Hora y fecha de este dispositivo.', props: [] },
  { id: 'battery',   name: 'Batería',            description: 'Nivel y carga de este dispositivo.', props: [] },
  { id: 'connection',name: 'Conexión',           description: 'Red de este dispositivo: Wi-Fi/datos y velocidad aprox.', props: [] },
  { id: 'device-memory', name: 'Memoria y núcleos', description: 'Memoria y núcleos de este dispositivo.', props: [] },
  { id: 'storage',   name: 'Almacenamiento',     description: 'Espacio que usa esta app en este dispositivo.', props: [] },
  { id: 'screen',    name: 'Pantalla',           description: 'Resolución y orientación de este dispositivo.', props: [] },
  { id: 'device-system', name: 'Sistema del dispositivo', description: 'Plataforma, idioma y zona horaria de este dispositivo.', props: [] },
  { id: 'cpu',       name: 'CPU (servidor/PC)',  description: 'Uso de procesador del servidor o de la PC del agente.', props: [] },
  { id: 'ram',       name: 'RAM (servidor/PC)',  description: 'Memoria del servidor o de la PC del agente.', props: [] },
  { id: 'disk',      name: 'Disco (servidor/PC)',description: 'Disco del servidor o de la PC del agente.', props: [] },
  { id: 'network',   name: 'Red (servidor/PC)',  description: 'IP y tráfico del servidor o de la PC del agente.', props: [] },
  { id: 'system',    name: 'Sistema (servidor/PC)', description: 'Equipo y uptime del servidor o de la PC del agente.', props: [] },
  { id: 'processes', name: 'Procesos (servidor/PC)', description: 'Procesos del servidor o de la PC del agente.', props: [] },
  { id: 'notes',     name: 'Notas',              description: 'Nota editable que queda en el teléfono.', props: [] },
  { id: 'checklist', name: 'Checklist',          description: 'Lista de tareas tildable en el teléfono.', props: [] },
  { id: 'pomodoro',  name: 'Pomodoro',           description: 'Temporizador de enfoque 25/5.', props: [] },
  { id: 'shortcut',  name: 'Atajo web',          description: 'Abre una URL en el teléfono.', props: [
      { key: 'label', label: 'Texto del botón', type: 'text' },
      { key: 'url', label: 'URL (https://…)', type: 'url' } ] },
  { id: 'action',    name: 'Botón de acción',    description: 'Ejecuta una acción permitida en la PC.', props: [
      { key: 'label', label: 'Texto del botón', type: 'text' },
      { key: 'actionId', label: 'Acción (id de la allowlist)', type: 'action' } ] },
  { id: 'media',     name: 'Media y volumen',    description: 'Play/pausa, siguiente, anterior y volumen de la PC.', props: [] },
  { id: 'webhook',   name: 'Valor webhook',      description: 'Último valor recibido por webhook.', props: [
      { key: 'label', label: 'Título', type: 'text' },
      { key: 'name', label: 'Nombre del webhook', type: 'text' } ] },
  { id: 'text',      name: 'Texto libre',        description: 'Un texto fijo a tu manera.', props: [
      { key: 'label', label: 'Título', type: 'text' },
      { key: 'text', label: 'Texto', type: 'text' } ] },
];

export const WIDGET_IDS = new Set(WIDGETS.map((w) => w.id));
export const SPANS = ['1x1', '2x1', '1x2', '2x2'];

export function isValidWidget(w) {
  return Boolean(w) && typeof w === 'object'
    && WIDGET_IDS.has(w.type)
    && (w.span === undefined || SPANS.includes(w.span))
    && (w.props === undefined || (w.props && typeof w.props === 'object' && !Array.isArray(w.props)));
}
