// Registro de widgets de Deck KNJ.
//
// Para agregar un widget nuevo:
//   1. Sumá su definición acá (id, nombre, descripción, props editables).
//   2. Sumá su render en public/js/widgets.js con el mismo id.
//   3. Si necesita datos nuevos del agente, exponelos en src/stats.js
//      (o en una ruta nueva de src/agent.js) y leelos desde el render.
// El editor y la validación de config se arman solos desde este registro.

export const WIDGETS = [
  { id: 'clock',     name: 'Reloj y fecha',      description: 'Hora grande y fecha del día.', props: [] },
  { id: 'cpu',       name: 'CPU',                description: 'Uso de procesador en vivo.', props: [] },
  { id: 'ram',       name: 'Memoria RAM',        description: 'Memoria usada / total.', props: [] },
  { id: 'disk',      name: 'Disco',              description: 'Espacio usado del disco principal.', props: [] },
  { id: 'network',   name: 'Red',                description: 'Dirección IP local y tráfico (Linux).', props: [] },
  { id: 'system',    name: 'Sistema',            description: 'Equipo, sistema operativo y tiempo encendido.', props: [] },
  { id: 'processes', name: 'Procesos',           description: 'Procesos que más consumen.', props: [] },
  { id: 'notes',     name: 'Notas',              description: 'Nota editable que queda en el teléfono.', props: [] },
  { id: 'checklist', name: 'Checklist',          description: 'Lista de tareas tildable en el teléfono.', props: [] },
  { id: 'pomodoro',  name: 'Pomodoro',           description: 'Temporizador de enfoque 25/5.', props: [] },
  { id: 'shortcut',  name: 'Atajo web',          description: 'Botón grande que abre una URL en el teléfono.', props: [
      { key: 'label', label: 'Texto del botón', type: 'text' },
      { key: 'url', label: 'URL (https://…)', type: 'url' } ] },
  { id: 'action',    name: 'Botón de acción',    description: 'Ejecuta una acción de la allowlist del agente (abrir app/URL en la PC).', props: [
      { key: 'label', label: 'Texto del botón', type: 'text' },
      { key: 'actionId', label: 'Acción (id de la allowlist)', type: 'action' } ] },
  { id: 'media',     name: 'Media y volumen',    description: 'Play/pausa, siguiente, anterior y volumen de la PC.', props: [] },
  { id: 'webhook',   name: 'Valor webhook',      description: 'Muestra el último valor recibido por POST /api/webhook/<nombre>.', props: [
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
