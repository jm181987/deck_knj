// Registro de widgets de Deck KNJ (183 widgets; minSpan v0.23.0; lectura de PC v0.24.0; estado en vivo v0.25.0; atajos en la PC v0.26.0; control y rendimiento v0.27.0).
//
// Para agregar un widget nuevo:
//   1. Sumá su definición acá (id, nombre, categoría, descripción, icono,
//      tamaño por defecto y props editables).
//   2. Sumá su render en public/js/widgets.js con el mismo id.
//   3. Si necesita datos nuevos del agente, exponelos en src/stats.js
//      (o en una ruta nueva de src/agent.js) y leelos desde el render.
// El editor (paleta con buscador y categorías) y la validación de config
// se arman solos desde este registro. Sin relleno falso: cada widget
// muestra/hace algo real con datos del navegador, del agente o de APIs
// públicas sin clave; lo que no se puede medir se declara en el widget.

export const WIDGET_CATEGORIES = ['Este dispositivo', 'Esta PC / Servidor',
  'Tiempo', 'Productividad', 'Web y datos', 'Control', 'IA',
  'Automatización / Casa', 'Streaming / OBS', 'KNJ'];

export const WIDGETS = [
  {"id": "clock", "name": "Reloj y fecha", "category": "Este dispositivo", "description": "Hora y fecha de este dispositivo.", "icon": "◷", "defaultSpan": "2x1", "props": []},
  {"id": "battery", "name": "Batería", "category": "Este dispositivo", "description": "Nivel y carga de este dispositivo.", "icon": "▭", "defaultSpan": "1x1", "props": []},
  {"id": "connection", "name": "Conexión", "category": "Este dispositivo", "description": "Red de este dispositivo: Wi-Fi/datos y velocidad aprox.", "icon": "⇅", "defaultSpan": "1x1", "props": []},
  {"id": "device-memory", "name": "Memoria y núcleos", "category": "Este dispositivo", "description": "Memoria y núcleos de este dispositivo.", "icon": "▦", "defaultSpan": "1x1", "props": []},
  {"id": "storage", "name": "Almacenamiento", "category": "Este dispositivo", "description": "Espacio que usa esta app en este dispositivo.", "icon": "◉", "defaultSpan": "1x1", "props": []},
  {"id": "screen", "name": "Pantalla", "category": "Este dispositivo", "description": "Resolución y orientación de este dispositivo.", "icon": "▯", "defaultSpan": "1x1", "props": []},
  {"id": "device-system", "name": "Sistema del dispositivo", "category": "Este dispositivo", "description": "Plataforma, idioma y zona horaria.", "icon": "⬢", "defaultSpan": "1x1", "props": []},
  {"id": "ping", "name": "Ping al agente", "category": "Este dispositivo", "description": "Latencia real hasta el agente Deck KNJ.", "icon": "◎", "defaultSpan": "1x1", "props": []},
  {"id": "orientation", "name": "Orientación", "category": "Este dispositivo", "description": "Vertical/horizontal y ángulo de este dispositivo.", "icon": "⟳", "defaultSpan": "1x1", "props": []},
  {"id": "geolocation", "name": "Ubicación", "category": "Este dispositivo", "description": "Coordenadas GPS de este dispositivo, con tu permiso.", "icon": "⌖", "defaultSpan": "2x1", "props": []},
  {"id": "wake-lock", "name": "Pantalla encendida", "category": "Este dispositivo", "description": "Mantiene la pantalla despierta mientras el panel está abierto.", "icon": "☀", "defaultSpan": "1x1", "props": []},
  {"id": "fullscreen", "name": "Pantalla completa", "category": "Este dispositivo", "description": "Entra o sale de pantalla completa.", "icon": "⛶", "defaultSpan": "1x1", "props": []},
  {"id": "vibrate", "name": "Vibrar", "category": "Este dispositivo", "description": "Hace vibrar este dispositivo.", "icon": "≋", "defaultSpan": "1x1", "props": []},
  {"id": "torch", "name": "Linterna", "category": "Este dispositivo", "description": "Linterna de la cámara, si el navegador la expone.", "icon": "✦", "defaultSpan": "1x1", "props": []},
  {"id": "session-time", "name": "Tiempo de sesión", "category": "Este dispositivo", "description": "Cuánto lleva abierto el panel en este dispositivo.", "icon": "◔", "defaultSpan": "1x1", "props": []},
  {"id": "cpu", "name": "CPU", "category": "Esta PC / Servidor", "description": "Uso de procesador del servidor o de la PC del agente.", "icon": "▦", "defaultSpan": "2x1", "props": []},
  {"id": "ram", "name": "RAM", "category": "Esta PC / Servidor", "description": "Memoria del servidor o de la PC del agente.", "icon": "▤", "defaultSpan": "1x1", "props": []},
  {"id": "disk", "name": "Disco", "category": "Esta PC / Servidor", "description": "Disco del servidor o de la PC del agente.", "icon": "◉", "defaultSpan": "1x1", "props": []},
  {"id": "network", "name": "Red", "category": "Esta PC / Servidor", "description": "IP y tráfico del servidor o de la PC del agente.", "icon": "⇅", "defaultSpan": "2x1", "props": []},
  {"id": "system", "name": "Sistema", "category": "Esta PC / Servidor", "description": "Equipo y uptime del servidor o de la PC del agente.", "icon": "⬢", "defaultSpan": "2x1", "props": []},
  {"id": "processes", "name": "Procesos", "category": "Esta PC / Servidor", "description": "Procesos que más consumen en la PC/servidor.", "icon": "☰", "defaultSpan": "2x2", "props": []},
  {"id": "temperature", "name": "Temperatura", "category": "Esta PC / Servidor", "description": "Temperatura del equipo, si el sistema la expone.", "icon": "♨", "defaultSpan": "1x1", "props": []},
  {"id": "gpu", "name": "GPU", "category": "Esta PC / Servidor", "description": "GPU NVIDIA vía nvidia-smi, si está presente.", "icon": "▩", "defaultSpan": "2x1", "props": []},
  {"id": "pc-battery", "name": "Batería de la PC", "category": "Esta PC / Servidor", "description": "Batería de la notebook/servidor, si existe.", "icon": "▭", "defaultSpan": "1x1", "props": []},
  {"id": "load", "name": "Carga del sistema", "category": "Esta PC / Servidor", "description": "Load average 1/5/15 min de la PC/servidor.", "icon": "≣", "defaultSpan": "1x1", "props": []},
  {"id": "uptime", "name": "Uptime", "category": "Esta PC / Servidor", "description": "Tiempo encendido de la PC/servidor.", "icon": "◔", "defaultSpan": "1x1", "props": []},
  {"id": "top-process", "name": "Proceso principal", "category": "Esta PC / Servidor", "description": "El proceso que más consume ahora.", "icon": "▲", "defaultSpan": "2x1", "props": []},
  {"id": "traffic", "name": "Tráfico de red", "category": "Esta PC / Servidor", "description": "Subida y bajada actuales de la PC/servidor.", "icon": "⇅", "defaultSpan": "1x1", "props": []},
  {"id": "cpu-model", "name": "Procesador", "category": "Esta PC / Servidor", "description": "Modelo y núcleos de la PC/servidor.", "icon": "▦", "defaultSpan": "2x1", "props": []},
  {"id": "date", "name": "Fecha", "category": "Tiempo", "description": "Día, fecha y semana del año.", "icon": "▦", "defaultSpan": "1x1", "props": []},
  {"id": "stopwatch", "name": "Cronómetro", "category": "Tiempo", "description": "Cronómetro con vueltas en este dispositivo.", "icon": "◷", "defaultSpan": "1x1", "props": []},
  {"id": "timer", "name": "Temporizador", "category": "Tiempo", "description": "Cuenta atrás configurable con aviso por vibración.", "icon": "◐", "defaultSpan": "1x1", "props": [{"key": "minutes", "label": "Minutos", "type": "number", "default": "10"}]},
  {"id": "countdown", "name": "Cuenta regresiva", "category": "Tiempo", "description": "Días y horas hasta una fecha que elijas.", "icon": "⌛", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Qué esperás", "type": "text"}, {"key": "date", "label": "Fecha (AAAA-MM-DD)", "type": "text", "default": "2027-01-01"}]},
  {"id": "world-clock", "name": "Hora mundial", "category": "Tiempo", "description": "Hora en otra zona horaria.", "icon": "◎", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Ciudad", "type": "text"}, {"key": "timezone", "label": "Zona horaria (ej. Europe/Madrid)", "type": "text", "default": "Europe/Madrid"}]},
  {"id": "calendar", "name": "Calendario del mes", "category": "Tiempo", "description": "Mes actual con hoy marcado.", "icon": "▦", "defaultSpan": "2x2", "props": []},
  {"id": "year-progress", "name": "Progreso del año", "category": "Tiempo", "description": "Cuánto del año ya pasó.", "icon": "▰", "defaultSpan": "2x1", "props": []},
  {"id": "pomodoro", "name": "Pomodoro", "category": "Tiempo", "description": "Temporizador de enfoque 25/5.", "icon": "◐", "defaultSpan": "1x1", "props": []},
  {"id": "notes", "name": "Notas", "category": "Productividad", "description": "Nota editable que queda en el teléfono.", "icon": "✎", "defaultSpan": "2x1", "props": []},
  {"id": "checklist", "name": "Checklist", "category": "Productividad", "description": "Lista de tareas tildable en el teléfono.", "icon": "✓", "defaultSpan": "2x2", "props": []},
  {"id": "habits", "name": "Hábitos de la semana", "category": "Productividad", "description": "Hábitos diarios tildables, se reinician cada semana.", "icon": "✓", "defaultSpan": "2x2", "props": [{"key": "items", "label": "Hábitos separados por coma", "type": "text", "default": "Entrenar,Leer,Sin azúcar"}]},
  {"id": "counter", "name": "Contador", "category": "Productividad", "description": "Contador +/− que queda guardado en el teléfono.", "icon": "＋", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Qué contás", "type": "text"}]},
  {"id": "dice", "name": "Dado", "category": "Productividad", "description": "Tira un dado de 6 caras.", "icon": "⚄", "defaultSpan": "1x1", "props": []},
  {"id": "coin", "name": "Moneda", "category": "Productividad", "description": "Cara o cruz.", "icon": "◍", "defaultSpan": "1x1", "props": []},
  {"id": "calculator", "name": "Calculadora rápida", "category": "Productividad", "description": "Operaciones básicas sin salir del panel.", "icon": "＝", "defaultSpan": "2x1", "props": []},
  {"id": "converter", "name": "Conversor de unidades", "category": "Productividad", "description": "Longitud, peso, temperatura y datos.", "icon": "⇄", "defaultSpan": "2x1", "props": []},
  {"id": "password-gen", "name": "Generador de contraseñas", "category": "Productividad", "description": "Contraseña segura generada en este dispositivo.", "icon": "⚿", "defaultSpan": "2x1", "props": []},
  {"id": "uuid-gen", "name": "Generador UUID", "category": "Productividad", "description": "UUID v4 generado en este dispositivo.", "icon": "№", "defaultSpan": "2x1", "props": []},
  {"id": "qr-code", "name": "Código QR", "category": "Productividad", "description": "QR de un texto o URL, generado por el agente.", "icon": "▞", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Título", "type": "text"}, {"key": "text", "label": "Texto o URL", "type": "text", "default": "https://tuweb.knjpro.site"}]},
  {"id": "image", "name": "Imagen", "category": "Productividad", "description": "Una imagen desde una URL.", "icon": "▧", "defaultSpan": "2x2", "props": [{"key": "label", "label": "Título", "type": "text"}, {"key": "url", "label": "URL de la imagen", "type": "url"}]},
  {"id": "text", "name": "Texto libre", "category": "Productividad", "description": "Un texto fijo a tu manera.", "icon": "T", "defaultSpan": "2x1", "props": [{"key": "label", "label": "Título", "type": "text"}, {"key": "text", "label": "Texto", "type": "textarea"}]},
  {"id": "weather", "name": "Clima", "category": "Web y datos", "description": "Clima actual y de hoy, Open-Meteo sin clave.", "icon": "☁", "defaultSpan": "2x1", "props": [{"key": "label", "label": "Lugar", "type": "text", "default": "Rivera"}, {"key": "lat", "label": "Latitud", "type": "number", "default": "-30.9053"}, {"key": "lon", "label": "Longitud", "type": "number", "default": "-55.5508"}]},
  {"id": "crypto", "name": "Cripto", "category": "Web y datos", "description": "Precio de una criptomoneda en USD, sin clave.", "icon": "₿", "defaultSpan": "1x1", "props": [{"key": "coin", "label": "Moneda (bitcoin, ethereum…)", "type": "text", "default": "bitcoin"}]},
  {"id": "fx", "name": "Cotización moneda", "category": "Web y datos", "description": "Tipo de cambio entre dos monedas, sin clave.", "icon": "$", "defaultSpan": "1x1", "props": [{"key": "from", "label": "Desde (USD, BRL, UYU…)", "type": "text", "default": "USD"}, {"key": "to", "label": "Hasta", "type": "text", "default": "UYU"}]},
  {"id": "rss", "name": "Titulares RSS", "category": "Web y datos", "description": "Últimos titulares de un feed RSS/Atom.", "icon": "☰", "defaultSpan": "2x2", "props": [{"key": "label", "label": "Título", "type": "text"}, {"key": "url", "label": "URL del feed", "type": "url", "default": "https://feeds.bbci.co.uk/mundo/rss.xml"}]},
  {"id": "site-status", "name": "Estado de un sitio", "category": "Web y datos", "description": "Si un sitio responde y cuánto tarda.", "icon": "●", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Nombre", "type": "text"}, {"key": "url", "label": "URL", "type": "url", "default": "https://tuweb.knjpro.site"}]},
  {"id": "github-repo", "name": "Repo de GitHub", "category": "Web y datos", "description": "Estrellas, issues y último push de un repo público.", "icon": "⑂", "defaultSpan": "2x1", "props": [{"key": "repo", "label": "owner/repo", "type": "text", "default": "jm181987/deck_knj"}]},
  {"id": "webhook", "name": "Valor webhook", "category": "Web y datos", "description": "Último valor recibido por webhook.", "icon": "⇥", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Título", "type": "text"}, {"key": "name", "label": "Nombre del webhook", "type": "text"}]},
  {"id": "shortcut", "name": "Atajo web", "category": "Control", "description": "Abre una URL en la PC (navegador del agente local).", "icon": "↗", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Texto del botón", "type": "text"}, {"key": "url", "label": "URL (https://…)", "type": "url"}]},
  {"id": "action", "name": "Botón de acción", "category": "Control", "description": "Controla la PC: bloquear, captura, abrir apps, media y más (solo agente local).", "icon": "▶", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Texto del botón", "type": "text"}, {"key": "actionId", "label": "Acción de la PC", "type": "action"}]},
  {"id": "macro", "name": "Macro de acciones", "category": "Control", "description": "Ejecuta varias acciones de la PC en secuencia.", "icon": "≫", "defaultSpan": "2x1", "props": [{"key": "label", "label": "Texto del botón", "type": "text"}, {"key": "actionIds", "label": "Acciones de la PC", "type": "actions"}]},
  {"id": "media", "name": "Media y volumen", "category": "Control", "description": "Play/pausa, siguiente, anterior y volumen de la PC.", "icon": "♪", "defaultSpan": "2x1", "props": []},
  {"id": "media-play", "name": "Play / Pausa", "category": "Control", "description": "Botón grande de play/pausa de la PC.", "icon": "⏯", "defaultSpan": "1x1", "props": []},
  {"id": "volume", "name": "Volumen", "category": "Control", "description": "Subir, bajar y silenciar la PC.", "icon": "♪", "defaultSpan": "1x1", "props": []},
  {"id": "webhook-post", "name": "Botón webhook", "category": "Control", "description": "Envía un POST a una URL al tocarlo.", "icon": "⇥", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Texto del botón", "type": "text"}, {"key": "url", "label": "URL destino", "type": "url"}, {"key": "body", "label": "Cuerpo JSON (opcional)", "type": "textarea"}]},
  {"id": "clipboard", "name": "Portapapeles", "category": "Control", "description": "Pega el texto del portapapeles de este dispositivo.", "icon": "▤", "defaultSpan": "2x1", "props": []},
  {"id": "share", "name": "Compartir", "category": "Control", "description": "Comparte un texto/URL con las apps del teléfono.", "icon": "↗", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Texto del botón", "type": "text"}, {"key": "text", "label": "Texto a compartir", "type": "text", "default": "https://tuweb.knjpro.site"}]},
  {"id": "ai-chat", "name": "Chat con IA", "category": "IA", "description": "Chat rápido con tu proveedor de IA desde el teléfono. La clave vive en el agente.", "icon": "✦", "defaultSpan": "2x2", "props": [{"key": "provider", "label": "Proveedor", "type": "ai-provider", "default": "principal"}, {"key": "model", "label": "Modelo (vacío = el del proveedor)", "type": "text"}, {"key": "system", "label": "Instrucción de sistema (opcional)", "type": "textarea"}, {"key": "monthlyTokenLimit", "label": "Límite mensual de tokens (opcional)", "type": "number"}, {"key": "monthlyRequestLimit", "label": "Límite mensual de pedidos (opcional)", "type": "number"}]},
  {"id": "ai-usage", "name": "Cuota y uso de IA", "category": "IA", "description": "Tokens, pedidos y costo estimado del mes, con aviso al 80/100%.", "icon": "▰", "defaultSpan": "2x1", "props": [{"key": "provider", "label": "Proveedor", "type": "ai-provider", "default": "principal"}, {"key": "model", "label": "Modelo (vacío = todos)", "type": "text"}, {"key": "monthlyTokenLimit", "label": "Límite mensual de tokens", "type": "number"}, {"key": "monthlyRequestLimit", "label": "Límite mensual de pedidos", "type": "number"}, {"key": "priceInputPer1M", "label": "Precio entrada / 1M tokens (opcional)", "type": "number"}, {"key": "priceOutputPer1M", "label": "Precio salida / 1M tokens (opcional)", "type": "number"}]},
  {"id": "ai-status", "name": "Estado de proveedores IA", "category": "IA", "description": "Semáforo, latencia y último error de cada proveedor configurado.", "icon": "●", "defaultSpan": "2x1", "props": []},
  {"id": "ai-sessions", "name": "Sesiones de IA", "category": "IA", "description": "Sesiones guardadas en el agente: continuar, renombrar o borrar.", "icon": "☰", "defaultSpan": "2x2", "props": []},
  {"id": "ai-approvals", "name": "Aprobaciones de IA", "category": "IA", "description": "Acciones sensibles propuestas por la IA: aprobás o rechazás, nunca se ejecutan solas.", "icon": "✓", "defaultSpan": "2x2", "props": []},
  {"id": "automation-status", "name": "Automatización", "category": "Automatización / Casa", "description": "Reglas activas y último disparo del agente.", "icon": "⚙", "defaultSpan": "2x1", "props": []},
  {"id": "automation-history", "name": "Historial de reglas", "category": "Automatización / Casa", "description": "Últimas ejecuciones de reglas y webhooks.", "icon": "☰", "defaultSpan": "2x2", "props": []},
  {"id": "rule-run", "name": "Ejecutar regla", "category": "Automatización / Casa", "description": "Dispara una regla de automatización al tocarlo.", "icon": "▶", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Texto del botón", "type": "text"}, {"key": "ruleId", "label": "Regla", "type": "automation-rule"}]},
  {"id": "notifications", "name": "Notificaciones", "category": "Automatización / Casa", "description": "Avisos de reglas y del agente en el panel.", "icon": "🔔", "defaultSpan": "2x2", "props": []},
  {"id": "mqtt-status", "name": "Estado MQTT", "category": "Automatización / Casa", "description": "Conexión con el broker MQTT del agente.", "icon": "⇄", "defaultSpan": "2x1", "props": []},
  {"id": "mqtt-value", "name": "Valor MQTT", "category": "Automatización / Casa", "description": "Último valor de un topic MQTT.", "icon": "⇥", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Título", "type": "text"}, {"key": "topic", "label": "Topic (ej. casa/temp)", "type": "text"}]},
  {"id": "mqtt-publish", "name": "Publicar MQTT", "category": "Automatización / Casa", "description": "Publica un payload en un topic al tocarlo.", "icon": "⇤", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Texto del botón", "type": "text"}, {"key": "topic", "label": "Topic", "type": "text"}, {"key": "payload", "label": "Payload", "type": "text", "default": "ON"}]},
  {"id": "ha-status", "name": "Estado Home Assistant", "category": "Automatización / Casa", "description": "Si Home Assistant está configurado y responde.", "icon": "⌂", "defaultSpan": "2x1", "props": []},
  {"id": "ha-entity", "name": "Entidad Home Assistant", "category": "Automatización / Casa", "description": "Estado de una entidad de tu casa.", "icon": "⌂", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Título (opcional)", "type": "text"}, {"key": "entityId", "label": "Entidad", "type": "ha-entity"}]},
  {"id": "ha-switch", "name": "Interruptor HA", "category": "Automatización / Casa", "description": "Encender/apagar un interruptor de Home Assistant.", "icon": "⏻", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Título (opcional)", "type": "text"}, {"key": "entityId", "label": "Entidad", "type": "ha-entity"}]},
  {"id": "ha-light", "name": "Luz HA", "category": "Automatización / Casa", "description": "Luz de Home Assistant con brillo.", "icon": "💡", "defaultSpan": "2x1", "props": [{"key": "label", "label": "Título (opcional)", "type": "text"}, {"key": "entityId", "label": "Entidad", "type": "ha-entity"}]},
  {"id": "ha-scene", "name": "Escena / script HA", "category": "Automatización / Casa", "description": "Activa una escena o script de Home Assistant.", "icon": "✦", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Texto del botón", "type": "text"}, {"key": "entityId", "label": "Entidad", "type": "ha-entity"}]},
  {"id": "ha-climate", "name": "Clima HA", "category": "Automatización / Casa", "description": "Termostato de Home Assistant: actual y objetivo.", "icon": "♨", "defaultSpan": "2x1", "props": [{"key": "label", "label": "Título (opcional)", "type": "text"}, {"key": "entityId", "label": "Entidad", "type": "ha-entity"}]},
  {"id": "knj-ai-status", "name": "IA de KNJ BOT CLOUD", "category": "KNJ", "description": "Salud general de bots.knjpro.site (el semáforo interno de IA no es público).", "icon": "✦", "defaultSpan": "2x1", "props": []},
  {"id": "knj-bots", "name": "Estado bots KNJ", "category": "KNJ", "description": "Salud de KNJ BOT CLOUD (bots.knjpro.site).", "icon": "⬢", "defaultSpan": "2x1", "props": []},
  {"id": "smart-stack", "name": "Pila inteligente", "category": "Productividad", "description": "Varios widgets en uno: rotan solos y se cambia tocando o deslizando.", "icon": "▦", "defaultSpan": "2x2", "props": [{"key": "intervalSec", "label": "Segundos por widget", "type": "number", "default": "10"}, {"key": "items", "label": "Widgets de la pila", "type": "widgets"}]},
  {"id": "radio", "name": "Radio", "category": "Control", "description": "Radio por internet con play, pausa y volumen.", "icon": "♪", "defaultSpan": "2x1", "props": [{"key": "label", "label": "Nombre de la radio", "type": "text", "default": "SomaFM Groove Salad"}, {"key": "url", "label": "URL del stream", "type": "url", "default": "https://ice1.somafm.com/groovesalad-128-mp3"}]},
  {"id": "now-playing", "name": "Sonando ahora", "category": "Control", "description": "Qué suena en este dispositivo, si el navegador lo expone.", "icon": "♪", "defaultSpan": "2x1", "props": []},
  {"id": "external-ping", "name": "Ping externo", "category": "Web y datos", "description": "Latencia TCP hasta un host y puerto que elijas, vía el agente.", "icon": "◎", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Nombre", "type": "text"}, {"key": "host", "label": "Host", "type": "text", "default": "1.1.1.1"}, {"key": "port", "label": "Puerto", "type": "number", "default": "443"}]},
  {"id": "github-ci", "name": "CI de GitHub", "category": "Web y datos", "description": "Últimas corridas de GitHub Actions de un repo público.", "icon": "⑂", "defaultSpan": "2x2", "props": [{"key": "repo", "label": "owner/repo", "type": "text", "default": "jm181987/deck_knj"}]},
  {"id": "github-reviews", "name": "PRs de GitHub", "category": "Web y datos", "description": "Pull requests abiertas y revisiones pedidas de un repo público.", "icon": "⑂", "defaultSpan": "2x2", "props": [{"key": "repo", "label": "owner/repo", "type": "text", "default": "jm181987/deck_knj"}]},
  {"id": "prayer-times", "name": "Horarios de oración", "category": "Tiempo", "description": "Horarios de oración del día y la próxima, Aladhan sin clave.", "icon": "◐", "defaultSpan": "2x2", "props": [{"key": "label", "label": "Lugar", "type": "text", "default": "Rivera"}, {"key": "lat", "label": "Latitud", "type": "number", "default": "-30.9053"}, {"key": "lon", "label": "Longitud", "type": "number", "default": "-55.5508"}, {"key": "method", "label": "Método de cálculo (Aladhan)", "type": "number", "default": "3"}]},
  {"id": "notification-center", "name": "Centro de notificaciones", "category": "Automatización / Casa", "description": "Avisos persistentes del agente: no leídas, tocar marca leída.", "icon": "🔔", "defaultSpan": "2x2", "props": []},
  {"id": "process-control", "name": "Control de procesos", "category": "Control", "description": "Terminar, matar, suspender o reanudar procesos de la PC local.", "icon": "☰", "defaultSpan": "2x2", "props": []},
  {"id": "key-combo", "name": "Atajos de teclado", "category": "Control", "description": "Combinaciones de teclas permitidas en la PC local.", "icon": "⌘", "defaultSpan": "2x1", "props": []},
  {"id": "history-chart", "name": "Gráfico histórico", "category": "Esta PC / Servidor", "description": "Última hora de CPU, RAM, red o batería en un gráfico.", "icon": "▰", "defaultSpan": "2x2", "props": [{"key": "metric", "label": "Métrica (cpu, ram, network, battery)", "type": "text", "default": "cpu"}]},
  {"id": "knj-links", "name": "Accesos KNJ", "category": "KNJ", "description": "Accesos rápidos a KNJ: web, bots y WhatsApp.", "icon": "↗", "defaultSpan": "2x1", "props": []},
  {"id": "obs-scene", "name": "Escenas OBS", "category": "Streaming / OBS", "description": "Escena en programa y cambio de escena en OBS (obs-websocket v5).", "icon": "▣", "defaultSpan": "2x2", "props": []},
  {"id": "obs-record", "name": "Grabar OBS", "category": "Streaming / OBS", "description": "Iniciar/detener la grabación de OBS con su tiempo.", "icon": "●", "defaultSpan": "1x1", "props": []},
  {"id": "obs-stream", "name": "Stream OBS", "category": "Streaming / OBS", "description": "Iniciar/detener la transmisión de OBS con su tiempo.", "icon": "◎", "defaultSpan": "1x1", "props": []},
  {"id": "obs-mic", "name": "Micrófono OBS", "category": "Streaming / OBS", "description": "Silenciar/activar el micrófono dentro de OBS.", "icon": "🎙", "defaultSpan": "1x1", "props": [{"key": "input", "label": "Nombre de la fuente (opcional)", "type": "text"}]},
  {"id": "audio-control", "name": "Audio de la PC", "category": "Control", "description": "Volumen de salida y mute de micrófono de la PC local.", "icon": "♪", "defaultSpan": "2x1", "props": []},
  {"id": "local-ai-sessions", "name": "Sesiones IA locales", "category": "IA", "description": "Sesiones de Claude Code y Codex en la PC local, solo metadatos.", "icon": "✦", "defaultSpan": "2x1", "props": []},
  {"id": "knj-status", "name": "Estado KNJ (CRM)", "category": "KNJ", "description": "Resumen de tu JSON de estado KNJ: CRM, prospección y bots, token solo en el agente.", "icon": "⬢", "defaultSpan": "2x2", "props": [{"key": "label", "label": "Título", "type": "text", "default": "KNJ"}]},
  // ---- v0.17.0: 65 widgets nuevos (170 en total) ----
  {"id": "compass", "name": "Brújula", "category": "Este dispositivo", "description": "Rumbo con el sensor de orientación, si el navegador lo expone.", "icon": "◎", "defaultSpan": "1x1", "props": []},
  {"id": "bubble-level", "name": "Nivel burbuja", "category": "Este dispositivo", "description": "Inclinación X/Y con el sensor de orientación.", "icon": "◍", "defaultSpan": "1x1", "props": []},
  {"id": "gps-speed", "name": "Velocímetro GPS", "category": "Este dispositivo", "description": "Velocidad y rumbo GPS de este dispositivo, con tu permiso.", "icon": "➤", "defaultSpan": "1x1", "props": []},
  {"id": "gps-altitude", "name": "Altímetro GPS", "category": "Este dispositivo", "description": "Altitud GPS y precisión vertical, si el dispositivo la expone.", "icon": "▲", "defaultSpan": "1x1", "props": []},
  {"id": "coordinates", "name": "Coordenadas", "category": "Este dispositivo", "description": "Coordenadas GPS para copiar o abrir en mapas.", "icon": "⌖", "defaultSpan": "2x1", "props": []},
  {"id": "network-quality", "name": "Calidad de red", "category": "Este dispositivo", "description": "Tipo de red, latencia estimada y ping real al agente.", "icon": "⇅", "defaultSpan": "2x1", "props": []},
  {"id": "device-capabilities", "name": "Capacidades", "category": "Este dispositivo", "description": "Qué APIs reales expone este navegador: compartir, vibración, portapapeles y más.", "icon": "⬢", "defaultSpan": "2x2", "props": []},
  {"id": "input-devices", "name": "Cámaras y micrófonos", "category": "Este dispositivo", "description": "Cantidad de cámaras, micrófonos y salidas que enumera el navegador.", "icon": "🎙", "defaultSpan": "2x1", "props": []},
  {"id": "network-interfaces", "name": "Interfaces de red", "category": "Esta PC / Servidor", "description": "Interfaces e IPs de la PC/servidor del agente.", "icon": "⇅", "defaultSpan": "2x2", "props": []},
  {"id": "disk-detail", "name": "Discos detalle", "category": "Esta PC / Servidor", "description": "Uso y espacio libre de los discos montados que el SO expone.", "icon": "◉", "defaultSpan": "2x2", "props": []},
  {"id": "agent-process", "name": "Proceso del agente", "category": "Esta PC / Servidor", "description": "PID, memoria y tiempo activo del agente Deck KNJ.", "icon": "⬢", "defaultSpan": "2x1", "props": []},
  {"id": "logged-users", "name": "Usuarios conectados", "category": "Esta PC / Servidor", "description": "Sesiones de usuario que el sistema operativo expone.", "icon": "☰", "defaultSpan": "2x1", "props": []},
  {"id": "services-status", "name": "Servicios activos", "category": "Esta PC / Servidor", "description": "Servicios en ejecución según systemd, Windows o launchd.", "icon": "⚙", "defaultSpan": "2x2", "props": []},
  {"id": "listening-ports", "name": "Puertos en escucha", "category": "Esta PC / Servidor", "description": "Puertos TCP/UDP en escucha que el SO permite ver.", "icon": "◎", "defaultSpan": "2x2", "props": []},
  {"id": "fan-speed", "name": "Ventiladores", "category": "Esta PC / Servidor", "description": "RPM de ventiladores si el hardware/SO los expone.", "icon": "✦", "defaultSpan": "1x1", "props": []},
  {"id": "system-health", "name": "Salud del sistema", "category": "Esta PC / Servidor", "description": "Resumen calculado de CPU, RAM, disco, temperatura y batería.", "icon": "♥", "defaultSpan": "2x1", "props": []},
  {"id": "sun-times", "name": "Sol hoy", "category": "Tiempo", "description": "Amanecer, mediodía solar, atardecer y duración del día calculados.", "icon": "☀", "defaultSpan": "2x1", "props": [{"key": "label", "label": "Lugar", "type": "text", "default": "Rivera"}, {"key": "lat", "label": "Latitud", "type": "number", "default": "-30.9053"}, {"key": "lon", "label": "Longitud", "type": "number", "default": "-55.5508"}]},
  {"id": "moon-phase", "name": "Fase lunar", "category": "Tiempo", "description": "Fase e iluminación aproximada de la Luna calculadas localmente.", "icon": "◐", "defaultSpan": "1x1", "props": []},
  {"id": "day-progress", "name": "Progreso del día", "category": "Tiempo", "description": "Cuánto del día pasó y cuánto queda.", "icon": "▰", "defaultSpan": "2x1", "props": []},
  {"id": "week-progress", "name": "Progreso de la semana", "category": "Tiempo", "description": "Avance de la semana lunes a domingo.", "icon": "▰", "defaultSpan": "2x1", "props": []},
  {"id": "month-progress", "name": "Progreso del mes", "category": "Tiempo", "description": "Avance del mes y días restantes.", "icon": "▰", "defaultSpan": "2x1", "props": []},
  {"id": "age-calculator", "name": "Edad exacta", "category": "Tiempo", "description": "Edad en años, meses y días desde una fecha de nacimiento.", "icon": "◷", "defaultSpan": "2x1", "props": [{"key": "birth", "label": "Fecha de nacimiento (AAAA-MM-DD)", "type": "text", "default": "1990-01-01"}]},
  {"id": "date-difference", "name": "Días entre fechas", "category": "Tiempo", "description": "Diferencia total y días laborables entre dos fechas.", "icon": "⇄", "defaultSpan": "2x1", "props": [{"key": "from", "label": "Desde (AAAA-MM-DD)", "type": "text", "default": "2026-01-01"}, {"key": "to", "label": "Hasta (AAAA-MM-DD)", "type": "text", "default": "2026-12-31"}]},
  {"id": "workweek", "name": "Semana laboral", "category": "Tiempo", "description": "Días laborables restantes y próximo fin de semana.", "icon": "▦", "defaultSpan": "1x1", "props": []},
  {"id": "shopping-list", "name": "Lista de compras", "category": "Productividad", "description": "Lista tildable persistente en este dispositivo.", "icon": "✓", "defaultSpan": "2x2", "props": []},
  {"id": "expenses-today", "name": "Gastos de hoy", "category": "Productividad", "description": "Registrá gastos del día y mirá el total guardado localmente.", "icon": "＄", "defaultSpan": "2x2", "props": [{"key": "currency", "label": "Moneda", "type": "text", "default": "$U"}]},
  {"id": "water-intake", "name": "Agua diaria", "category": "Productividad", "description": "Vasos de agua de hoy contra una meta configurable.", "icon": "◍", "defaultSpan": "1x1", "props": [{"key": "goal", "label": "Meta de vasos", "type": "number", "default": "8"}]},
  {"id": "steps-manual", "name": "Pasos manuales", "category": "Productividad", "description": "Pasos cargados a mano contra una meta diaria; el navegador no los mide.", "icon": "➤", "defaultSpan": "1x1", "props": [{"key": "goal", "label": "Meta de pasos", "type": "number", "default": "8000"}]},
  {"id": "bmi", "name": "IMC", "category": "Productividad", "description": "Índice de masa corporal desde peso y altura.", "icon": "♥", "defaultSpan": "2x1", "props": [{"key": "weight", "label": "Peso (kg)", "type": "number", "default": "75"}, {"key": "height", "label": "Altura (cm)", "type": "number", "default": "175"}]},
  {"id": "breathing", "name": "Respiración guiada", "category": "Productividad", "description": "Ciclo guiado de inhalar, sostener y exhalar con vibración opcional.", "icon": "◌", "defaultSpan": "1x1", "props": [{"key": "seconds", "label": "Segundos por fase", "type": "number", "default": "4"}]},
  {"id": "meditation-timer", "name": "Meditación", "category": "Productividad", "description": "Temporizador de meditación con campana por vibración al terminar.", "icon": "◐", "defaultSpan": "1x1", "props": [{"key": "minutes", "label": "Minutos", "type": "number", "default": "10"}]},
  {"id": "decision-wheel", "name": "Ruleta de decisiones", "category": "Productividad", "description": "Elegí al azar entre opciones separadas por coma.", "icon": "◎", "defaultSpan": "2x1", "props": [{"key": "options", "label": "Opciones separadas por coma", "type": "text", "default": "Sí,No,Tal vez"}]},
  {"id": "name-generator", "name": "Generador de nombres", "category": "Productividad", "description": "Nombres cortos y pronunciables generados localmente.", "icon": "✎", "defaultSpan": "2x1", "props": [{"key": "prefix", "label": "Prefijo (opcional)", "type": "text"}]},
  {"id": "morse-code", "name": "Código Morse", "category": "Productividad", "description": "Texto a Morse y Morse a texto, localmente.", "icon": "≋", "defaultSpan": "2x2", "props": []},
  {"id": "text-transform", "name": "Transformar texto", "category": "Productividad", "description": "Mayúsculas, título, URL, binario, hex y conteo de palabras.", "icon": "T", "defaultSpan": "2x2", "props": []},
  {"id": "json-formatter", "name": "Formatear JSON", "category": "Productividad", "description": "Valida y ordena JSON localmente, con error exacto si no parsea.", "icon": "▦", "defaultSpan": "2x2", "props": []},
  {"id": "weather-hourly", "name": "Clima por horas", "category": "Web y datos", "description": "Próximas horas de temperatura y lluvia, Open-Meteo sin clave.", "icon": "☁", "defaultSpan": "2x2", "props": [{"key": "label", "label": "Lugar", "type": "text", "default": "Rivera"}, {"key": "lat", "label": "Latitud", "type": "number", "default": "-30.9053"}, {"key": "lon", "label": "Longitud", "type": "number", "default": "-55.5508"}]},
  {"id": "air-quality", "name": "Calidad del aire", "category": "Web y datos", "description": "AQI europeo y partículas PM2.5/PM10, Open-Meteo sin clave.", "icon": "◌", "defaultSpan": "2x1", "props": [{"key": "label", "label": "Lugar", "type": "text", "default": "Rivera"}, {"key": "lat", "label": "Latitud", "type": "number", "default": "-30.9053"}, {"key": "lon", "label": "Longitud", "type": "number", "default": "-55.5508"}]},
  {"id": "earthquakes", "name": "Terremotos recientes", "category": "Web y datos", "description": "Sismos recientes de USGS y el más cercano a tus coordenadas.", "icon": "≋", "defaultSpan": "2x2", "props": [{"key": "label", "label": "Lugar", "type": "text", "default": "Rivera"}, {"key": "lat", "label": "Latitud", "type": "number", "default": "-30.9053"}, {"key": "lon", "label": "Longitud", "type": "number", "default": "-55.5508"}]},
  {"id": "holidays", "name": "Próximo feriado", "category": "Web y datos", "description": "Próximo feriado público según Nager.Date, sin clave.", "icon": "▦", "defaultSpan": "2x1", "props": [{"key": "country", "label": "País (UY, BR, AR…)", "type": "text", "default": "UY"}]},
  {"id": "public-ip", "name": "IP pública", "category": "Web y datos", "description": "IP pública que ve internet para el agente, vía ipify.", "icon": "◎", "defaultSpan": "1x1", "props": []},
  {"id": "dns-lookup", "name": "Consulta DNS", "category": "Web y datos", "description": "Registros DNS públicos vía Google Public DNS.", "icon": "⇄", "defaultSpan": "2x2", "props": [{"key": "name", "label": "Dominio", "type": "text", "default": "knjpro.site"}, {"key": "type", "label": "Tipo (A, AAAA, MX, TXT…)", "type": "text", "default": "A"}]},
  {"id": "domain-rdap", "name": "Dominio RDAP", "category": "Web y datos", "description": "Registro y vencimiento públicos de un dominio vía RDAP.", "icon": "⬢", "defaultSpan": "2x1", "props": [{"key": "domain", "label": "Dominio", "type": "text", "default": "knjpro.site"}]},
  {"id": "certificate-expiry", "name": "Certificado SSL", "category": "Web y datos", "description": "Vencimiento del certificado público más reciente según crt.sh.", "icon": "⚿", "defaultSpan": "2x1", "props": [{"key": "domain", "label": "Dominio", "type": "text", "default": "knjpro.site"}]},
  {"id": "currency-converter", "name": "Conversor de moneda", "category": "Web y datos", "description": "Convertí un monto entre monedas con cotización pública.", "icon": "＄", "defaultSpan": "2x1", "props": [{"key": "amount", "label": "Monto", "type": "number", "default": "100"}, {"key": "from", "label": "Desde (USD, BRL, UYU…)", "type": "text", "default": "USD"}, {"key": "to", "label": "Hasta", "type": "text", "default": "UYU"}]},
  {"id": "crypto-market", "name": "Mercado cripto", "category": "Web y datos", "description": "Principales criptomonedas por capitalización, CoinGecko sin clave.", "icon": "₿", "defaultSpan": "2x2", "props": []},
  {"id": "market-index", "name": "Índice de mercado", "category": "Web y datos", "description": "Cotización pública de un símbolo vía Stooq, sin clave.", "icon": "▰", "defaultSpan": "2x1", "props": [{"key": "symbol", "label": "Símbolo Stooq (ej. ^spx)", "type": "text", "default": "^spx"}]},
  {"id": "trivia", "name": "Trivia", "category": "Web y datos", "description": "Pregunta de trivia de Open Trivia DB, sin clave.", "icon": "?", "defaultSpan": "2x2", "props": []},
  {"id": "volume-presets", "name": "Volumen rápido", "category": "Control", "description": "Presets de volumen exacto de la PC local cuando el SO lo expone.", "icon": "♪", "defaultSpan": "2x1", "props": []},
  {"id": "text-snippets", "name": "Atajos de texto", "category": "Control", "description": "Textos frecuentes guardados localmente para copiar.", "icon": "✎", "defaultSpan": "2x2", "props": [{"key": "items", "label": "Textos separados por |", "type": "textarea", "default": "Hola, ¿cómo estás?|Gracias|Quedo atento"}]},
  {"id": "panel-clipboard", "name": "Portapapeles del panel", "category": "Control", "description": "Historial local de textos que pegás o guardás en el panel.", "icon": "▤", "defaultSpan": "2x2", "props": []},
  {"id": "do-not-disturb", "name": "No molestar", "category": "Control", "description": "Estado local de foco del panel con temporizador opcional.", "icon": "◐", "defaultSpan": "1x1", "props": [{"key": "minutes", "label": "Minutos", "type": "number", "default": "30"}]},
  {"id": "quick-timers", "name": "Temporizadores rápidos", "category": "Control", "description": "Presets de 1, 5, 10 y 25 minutos con aviso por vibración.", "icon": "◷", "defaultSpan": "2x1", "props": []},
  {"id": "ai-prompt-library", "name": "Prompts IA", "category": "IA", "description": "Biblioteca local de prompts para copiar al chat con IA.", "icon": "✦", "defaultSpan": "2x2", "props": [{"key": "items", "label": "Prompts separados por |", "type": "textarea", "default": "Resumí esto en 3 puntos|Corregí la ortografía|Dame 5 ideas"}]},
  {"id": "ai-token-estimator", "name": "Estimador de tokens", "category": "IA", "description": "Estimación local y honesta de tokens desde caracteres y palabras.", "icon": "▰", "defaultSpan": "2x2", "props": []},
  {"id": "mqtt-toggle", "name": "Interruptor MQTT", "category": "Automatización / Casa", "description": "Publica ON/OFF en un topic y muestra el último valor recibido.", "icon": "⏻", "defaultSpan": "1x1", "props": [{"key": "label", "label": "Título", "type": "text"}, {"key": "topic", "label": "Topic", "type": "text"}, {"key": "onPayload", "label": "Payload encendido", "type": "text", "default": "ON"}, {"key": "offPayload", "label": "Payload apagado", "type": "text", "default": "OFF"}]},
  {"id": "ha-dashboard", "name": "Resumen de la casa", "category": "Automatización / Casa", "description": "Entidades Home Assistant por dominio y encendidas ahora.", "icon": "⌂", "defaultSpan": "2x2", "props": []},
  {"id": "webhook-values", "name": "Valores webhook", "category": "Automatización / Casa", "description": "Últimos valores recibidos por webhooks del agente.", "icon": "⇥", "defaultSpan": "2x2", "props": []},
  {"id": "rules-overview", "name": "Reglas resumen", "category": "Automatización / Casa", "description": "Reglas activas, pausadas y último disparo en una vista.", "icon": "⚙", "defaultSpan": "2x2", "props": []},
  {"id": "obs-status", "name": "Estado OBS", "category": "Streaming / OBS", "description": "Conexión, escena, grabación y stream de OBS en una vista.", "icon": "●", "defaultSpan": "2x1", "props": []},
  {"id": "obs-transition", "name": "Transición OBS", "category": "Streaming / OBS", "description": "Elegí la transición actual y disparala en modo estudio.", "icon": "⇄", "defaultSpan": "2x1", "props": []},
  {"id": "obs-source-mute", "name": "Fuentes OBS", "category": "Streaming / OBS", "description": "Silenciar o activar cualquier fuente de audio que OBS exponga.", "icon": "🎙", "defaultSpan": "2x2", "props": []},
  {"id": "obs-stats", "name": "Rendimiento OBS", "category": "Streaming / OBS", "description": "FPS, CPU, memoria y frames perdidos que reporta OBS.", "icon": "▰", "defaultSpan": "2x2", "props": []},
  {"id": "knj-sites-health", "name": "Sitios KNJ", "category": "KNJ", "description": "Estado y latencia de sitios KNJ configurados.", "icon": "●", "defaultSpan": "2x2", "props": [{"key": "urls", "label": "URLs separadas por coma", "type": "textarea", "default": "https://tuweb.knjpro.site,https://bots.knjpro.site,https://deck.knjpro.site"}]},
  {"id": "slack-mentions", "name": "Slack", "category": "Productividad", "description": "Menciones y últimos mensajes de tu canal de Slack (token del dueño en el agente).", "icon": "#", "defaultSpan": "2x2", "props": [{"key": "channel", "label": "Canal (vacío = el del agente)", "type": "text"}]},
  {"id": "sensors-detail", "name": "Sensores y GPU", "category": "Esta PC / Servidor", "description": "Zonas térmicas, hwmon y GPU AMD/Intel/NVIDIA que el SO exponga.", "icon": "♨", "defaultSpan": "2x2", "props": []},
  {"id": "knj-release", "name": "Versión Deck KNJ", "category": "KNJ", "description": "Versión instalada, última release y actualización disponible.", "icon": "⬢", "defaultSpan": "2x1", "props": []},
  // ---- v0.24.0: lectura total de la PC (solo agente local) ----
  {"id": "pc-explorer", "name": "Explorador de la PC", "category": "Esta PC / Servidor", "description": "Navegá cualquier carpeta de la PC, buscá, previsualizá y descargá. Solo lectura; el dueño activa el permiso por teléfono.", "icon": "▤", "defaultSpan": "2x2", "props": [{"key": "path", "label": "Carpeta inicial (vacío = raíces)", "type": "text"}]},
  {"id": "pc-processes-detail", "name": "Procesos detalle", "category": "Esta PC / Servidor", "description": "Todos los procesos de la PC con usuario, CPU, memoria y comando. Con nivel de control: finalizar procesos con confirmación.", "icon": "☰", "defaultSpan": "2x2", "props": []},
  {"id": "pc-installed", "name": "Programas instalados", "category": "Esta PC / Servidor", "description": "Programas instalados con buscador. Con nivel de control: abrir y desinstalar con confirmación.", "icon": "▦", "defaultSpan": "2x2", "props": []},
  {"id": "pc-env", "name": "Variables de entorno", "category": "Esta PC / Servidor", "description": "Entorno del agente; valores sensibles enmascarados salvo que el dueño los muestre.", "icon": "⚿", "defaultSpan": "2x2", "props": []},
  {"id": "pc-logs", "name": "Logs del sistema", "category": "Esta PC / Servidor", "description": "Eventos/logs recientes del sistema operativo, donde el SO lo permita.", "icon": "☰", "defaultSpan": "2x2", "props": []},
  {"id": "pc-live", "name": "Estado de la PC en vivo", "category": "Esta PC / Servidor", "description": "CPU, RAM, red, disco, GPU, procesos y más, actualizados cada segundo por stream del agente. Tocá para ver la pantalla completa.", "icon": "◉", "defaultSpan": "2x2", "props": []},
  {"id": "perf-processor", "name": "Rendimiento · Procesador", "category": "Esta PC / Servidor", "description": "Tarjeta PROCESSOR en vivo: modelo de CPU, % de uso, temperatura y gráfica histórica (stream 1 s del agente local).", "icon": "▰", "defaultSpan": "2x2", "props": []},
  {"id": "perf-graphics", "name": "Rendimiento · Gráficos", "category": "Esta PC / Servidor", "description": "Tarjeta GRAPHICS en vivo: modelo de GPU, % de uso, temperatura, watts y gráfica histórica.", "icon": "▰", "defaultSpan": "2x2", "props": []},
  {"id": "perf-memory", "name": "Rendimiento · Memoria", "category": "Esta PC / Servidor", "description": "Tarjeta MEMORY en vivo: RAM y VRAM usada/total con barras, discos con % y tiempo encendida.", "icon": "▰", "defaultSpan": "2x2", "props": []},
  {"id": "perf-network", "name": "Rendimiento · Red", "category": "Esta PC / Servidor", "description": "Tarjeta NETWORK en vivo: bajada/subida, ping y pérdida %, gráfica histórica doble.", "icon": "▰", "defaultSpan": "2x2", "props": []},
  {"id": "pc-registry", "name": "Registro de Windows", "category": "Esta PC / Servidor", "description": "Registro de Windows en solo lectura (HKLM/HKCU…). Solo en Windows.", "icon": "⬢", "defaultSpan": "2x2", "props": [{"key": "key", "label": "Clave (ej. HKLM\\SOFTWARE)", "type": "text", "default": "HKLM\\SOFTWARE"}]},
];

// Tamaño mínimo recomendado para que se lea sin cortarse (v0.23.0):
// por defecto el defaultSpan; los de lista/teclado/texto largo piden
// 2x2 aunque su default histórico fuera más chico. El editor avisa
// si un widget queda por debajo de este tamaño.
const MIN_SPAN_OVERRIDES = {
  calculator: '2x2', notes: '2x2', clipboard: '2x2',
  'audio-control': '2x2', volume: '2x1', media: '2x1',
  converter: '2x1', 'password-gen': '2x1',
};
for (const w of WIDGETS) w.minSpan = MIN_SPAN_OVERRIDES[w.id] || w.defaultSpan;

export const WIDGET_IDS = new Set(WIDGETS.map((w) => w.id));
export const SPANS = ['1x1', '2x1', '1x2', '2x2'];
// Grilla fina (v0.10.0): spans libres NxM y grilla por página.
// Límites: hasta 12 columnas y 8 filas por widget/página.
export const GRID_MAX = { cols: 12, rows: 8 };
export function parseSpan(span) {
  const m = String(span || '').match(/^(\d{1,2})x(\d{1,2})$/);
  if (!m) return null;
  const cols = Number(m[1]); const rows = Number(m[2]);
  if (cols < 1 || cols > GRID_MAX.cols || rows < 1 || rows > GRID_MAX.rows) return null;
  return { cols, rows };
}
export const isValidSpan = (span) => parseSpan(span) !== null;
// Grilla de página: { portrait:{cols,rows}, landscape:{cols,rows} }.
// Sin grilla = clásico (2 columnas vertical, 4 horizontal, filas libres).
export function sanitizeGrid(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const clean = (v) => {
    if (!v || typeof v !== 'object') return undefined;
    const cols = Math.round(Number(v.cols));
    const rows = Math.round(Number(v.rows));
    if (!(cols >= 1 && cols <= GRID_MAX.cols)) return undefined;
    if (!(rows >= 0 && rows <= GRID_MAX.rows)) return undefined;
    return { cols, rows };
  };
  const portrait = clean(raw.portrait);
  const landscape = clean(raw.landscape);
  if (!portrait && !landscape) return undefined;
  return { ...(portrait ? { portrait } : {}), ...(landscape ? { landscape } : {}) };
}

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export function isValidWidget(w) {
  const isAddon = typeof w?.type === 'string'
    && /^addon:[a-z0-9][a-z0-9-]{1,40}:[a-z0-9][a-z0-9-]{1,40}$/.test(w.type);
  if (!isPlainObject(w) || (!WIDGET_IDS.has(w.type) && !isAddon)) return false;
  if (w.span !== undefined && !isValidSpan(w.span)) return false;
  if (w.props !== undefined && !isPlainObject(w.props)) return false;
  // Apariencia (tema/colores por widget, fase 6): objeto si viene.
  if (w.appearance !== undefined && !isPlainObject(w.appearance)) return false;
  // Pila inteligente: hijos válidos y sin pilas anidadas.
  if (w.type === 'smart-stack' && w.props?.items !== undefined) {
    const items = w.props.items;
    if (!Array.isArray(items)) return false;
    if (!items.every((item) => isPlainObject(item)
      && item.type !== 'smart-stack' && isValidWidget(item))) return false;
  }
  return true;
}
