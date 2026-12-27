# Deck KNJ v0.16.0

Panel táctil propio: instalás el agente en tu PC y lo controlás desde tu teléfono. Los datos son de tu equipo, no de un servidor.

## Descargas
- **Windows**: `DeckKNJ-Setup.exe` — instalador con Node incluido, logo KNJ, acceso directo e inicio con Windows.
- **Android**: `DeckKNJ.apk` — app firmada con lector QR. Escaneá el QR del editor para emparejar.
- **Linux / macOS**: paquetes del agente con instalador de un clic.

## Novedades
- Actualización automática desde GitHub Releases: el agente chequea al arrancar y cada 6 h (configurable con DECK_UPDATE_INTERVAL_HOURS, desactivable con DECK_UPDATE_CHECK=0); el editor/panel avisa con banner y botón «Actualizar ahora» (solo admin del agente local). Windows descarga DeckKNJ-Setup.exe, verifica SHA-256 contra SHA256SUMS.txt si la release lo trae e instala en silencio reiniciando agente y bandeja. Linux/macOS descarga el paquete, lo verifica, hace backup e instala sobre la carpeta actual. En servidor/Coolify no se actualiza desde el panel: manda el deploy. La app Android avisa si hay APK nueva y abre su descarga.
- Agente local primero: instaladores Win/Linux/macOS y .exe de Windows.
- 105 widgets, 36 plantillas, 13 idiomas, editor con drag and drop y actualización sin refresh.
- Datos de sistema del dispositivo y de la PC, IA con cuotas y aprobaciones, automatización, MQTT, Home Assistant y OBS.
- App Android multi-PC con QR ML Kit.
- Windows: bandeja del sistema con logo KNJ (editor, panel, reiniciar, salir); el agente corre oculto, sin ventana negra.
- Control de PC con botones: catálogo integrado en el editor (bloquear, suspender, apagar, reiniciar con confirmación, captura a Imágenes, archivos, bloc de notas, calculadora, configuración, administrador de tareas, escritorio, media, volumen y micrófono). Solo agente local; sin tipear ids.
- OBS con una sola conexión persistente: los widgets y el editor ya no abren un socket nuevo por operación/tick (antes se veían varios puertos conectando); requests multiplexados, estado coalescido con caché corta y reconexión con backoff solo si se cae.
- OBS configurable desde el editor: host/IP, puerto (4455), contraseña y TLS, con Guardar y Probar conexión y estado/escena en vivo. La contraseña queda solo en el agente; las variables DECK_OBS_URL/PASSWORD quedan como respaldo.
- Windows: audio por aplicación (WASAPI): nivel exacto, mute de salida y micrófono, y slider + mute por cada app que suena, desde el widget Audio de la PC.

Nota: el .exe aún no tiene firma de certificado pago; Windows puede avisar «editor desconocido» (Más información → Ejecutar de todas formas).
