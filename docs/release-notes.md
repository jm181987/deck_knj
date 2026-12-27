# Deck KNJ v0.18.0

Panel táctil propio: instalás el agente en tu PC y lo controlás desde tu teléfono. Los datos son de tu equipo, no de un servidor.

## Descargas
- **Windows**: `DeckKNJ-Setup.exe` — instalador con Node incluido, logo KNJ, acceso directo e inicio con Windows.
- **Android**: `DeckKNJ.apk` — app firmada con lector QR. Escaneá el QR del editor para emparejar.
- **Linux / macOS**: paquetes del agente con instalador de un clic.

## Novedades
- **Todo entra en pantalla, sin scroll**: el panel calcula las filas reales que ocupan los widgets (spans y grilla fina incluidos) y reparte el alto/ancho disponible —ya descontados barra superior, puntos, banner y safe areas— entre esas filas. Si la página es densa, achica celdas, fuente, padding, iconos y botones con escala fluida (clamp) antes que scrollear; el contenido interno que igual no entra se recorta con «…». La vista previa del editor se ajusta igual, fiel al teléfono, en vertical y horizontal. Verificado con las 40 plantillas a 360×740, 390×844, 412×915, 844×390 y 768×1024: ninguna scrollea ni deja widgets fuera. Límite honesto: con muchísimos widgets o texto muy largo, todo se ve pero más chico/recortado (listas largas muestran las que entran).
- Versión siempre visible: el editor muestra «Deck KNJ vX» en el encabezado y «Versión instalada: X · Última: Y» en la sección Actualización; el panel del teléfono la muestra junto al logo y la bandeja de Windows en el tooltip y el menú.
- Actualización automática desde GitHub Releases: el agente chequea al arrancar y cada 6 h (configurable con DECK_UPDATE_INTERVAL_HOURS, desactivable con DECK_UPDATE_CHECK=0); el editor/panel avisa con banner y botón «Actualizar ahora» (solo admin del agente local). Windows descarga DeckKNJ-Setup.exe, verifica SHA-256 contra SHA256SUMS.txt si la release lo trae e instala en silencio reiniciando agente y bandeja. Linux/macOS descarga el paquete, lo verifica, hace backup e instala sobre la carpeta actual. En servidor/Coolify no se actualiza desde el panel: manda el deploy. La app Android avisa si hay APK nueva y abre su descarga.
- Agente local primero: instaladores Win/Linux/macOS y .exe de Windows.
- **170 widgets reales** (65 nuevos) y **40 plantillas**: brújula, nivel, GPS velocidad/altitud/coordenadas, calidad de red, capacidades, cámaras/micrófonos; interfaces, discos detalle, agente, usuarios, servicios, puertos, ventiladores y salud del sistema; sol/luna, progresos, edad, fechas y semana laboral; compras, gastos, agua, pasos manuales, IMC, respiración, meditación, ruleta, nombres, Morse, texto y JSON; clima por horas, aire, terremotos, feriados, IP pública, DNS, RDAP, SSL, conversor de moneda, mercado cripto, índice y trivia; volumen rápido, atajos de texto, portapapeles del panel, no molestar local, temporizadores rápidos, prompts IA y estimador de tokens; interruptor MQTT, resumen HA, webhooks y reglas; OBS estado/transición/fuentes/rendimiento; sitios KNJ y versión Deck KNJ. Plantillas nuevas: Vida diaria, Herramientas pro, Red y datos y OBS pro.
- Rendimiento con 170 widgets: ticks compartidos, un solo watch GPS, un solo listener de orientación, caché de APIs vía proxy anti-SSRF y extras de stats cacheados 30 s. Lo que el navegador/SO no expone se declara en el widget, no se inventa.
- Datos de sistema del dispositivo y de la PC, IA con cuotas y aprobaciones, automatización, MQTT, Home Assistant y OBS.
- App Android multi-PC con QR ML Kit.
- Windows: bandeja del sistema con logo KNJ (editor, panel, reiniciar, salir); el agente corre oculto, sin ventana negra.
- Control de PC con botones: catálogo integrado en el editor (bloquear, suspender, apagar, reiniciar con confirmación, captura a Imágenes, archivos, bloc de notas, calculadora, configuración, administrador de tareas, escritorio, media, volumen y micrófono). Solo agente local; sin tipear ids.
- OBS con una sola conexión persistente: los widgets y el editor ya no abren un socket nuevo por operación/tick (antes se veían varios puertos conectando); requests multiplexados, estado coalescido con caché corta y reconexión con backoff solo si se cae.
- OBS configurable desde el editor: host/IP, puerto (4455), contraseña y TLS, con Guardar y Probar conexión y estado/escena en vivo. La contraseña queda solo en el agente; las variables DECK_OBS_URL/PASSWORD quedan como respaldo.
- Windows: audio por aplicación (WASAPI): nivel exacto, mute de salida y micrófono, y slider + mute por cada app que suena, desde el widget Audio de la PC.

Nota: el .exe aún no tiene firma de certificado pago; Windows puede avisar «editor desconocido» (Más información → Ejecutar de todas formas).
