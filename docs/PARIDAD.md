# Paridad Deck KNJ — meta y checklist

**Meta declarada por Jorge:** Deck KNJ debe llegar a hacer todo lo que hace
[PhoneBox](https://github.com/ersinkoc/phonebox) (proyecto MIT de ersinkoc,
usado solo como referencia funcional; Deck KNJ es código propio, sin copiar
código, textos ni assets de PhoneBox).

Este checklist mapea las capacidades públicas de PhoneBox (según su README)
contra el estado de Deck KNJ y ordena el trabajo en fases. Se actualiza en
cada versión: una capacidad pasa a «hecho» solo cuando funciona en vivo,
no cuando está mergeada.

Estados: ✅ hecho · 🟡 parcial · ⬜ falta

## Agente y plataformas

| Capacidad | Estado | Nota |
|---|---|---|
| Agente Windows | 🟡 | `start-deck.bat` + autostart; falta instalador .exe y bandeja |
| Agente Linux | 🟡 | `start-deck.sh` + systemd de usuario; faltan .deb/.rpm/tar.gz |
| Agente macOS | 🟡 | `start-deck.command` + LaunchAgent; falta app de barra de menú |
| Icono bandeja/menú + ajustes en navegador | 🟡 | Editor en navegador sí; bandeja no |
| Instalador sin terminal / script de instalación | 🟡 | Doble clic por SO + autostart; falta instalador empaquetado |
| Actualizaciones del agente | 🟡 | Coolify auto-despliega; panel/editor avisan release nueva de GitHub con instrucciones, sin auto-instalar en local |
| Sin cuenta, sin nube, sin root | ✅ | Pairing local + token por teléfono |
| Deploy en servidor propio (Coolify) | ✅ | Extra de Deck KNJ, no está en la referencia |

## App del teléfono y conexión

| Capacidad | Estado | Nota |
|---|---|---|
| Panel pantalla completa en Android | ✅ | PWA instalable, wake lock |
| App Android nativa (APK) | 🟡 | App completa multi-PC; APK debug en Actions y workflow listo para firmar release si el dueño carga su keystore como secretos; falta publicar firmada |
| Conexión Wi-Fi con pairing | ✅ | Código de 6 dígitos de un solo uso |
| Pairing con QR + código de verificación | ✅ | QR propio en consola/editor, auto-pairing al escanear; falta verificar escaneo en teléfono real |
| Conexión USB (adb, depuración) | 🟡 | `adb reverse` desde el editor con detección; falta despertar al enchufar e instalar por USB |
| Fallback automático USB/Wi-Fi | ⬜ | |
| Tailscale | ✅ | IP 100.x detectada y etiquetada en consola/editor + guía |
| Panel en navegador (iPhone/iPad/tablet) | ✅ | La PWA abre en cualquier navegador moderno |
| App iOS nativa | ⬜ | |
| Multi-teléfono, cada uno con su layout | ✅ | Layout propio por dispositivo o compartido, editor elige cuál edita, SSE dirigido sin refresh |
| Un teléfono entre varias PC emparejadas | ✅ | App Android guarda varios agentes y cambia entre ellos (falta prueba en teléfono real) |
| Actualización de la app desde el panel | 🟡 | PWA se actualiza sola y hay aviso de release nueva; APK no se auto-actualiza |
| Teclas de volumen para cambiar página | ✅ | En la app Android (falta prueba en teléfono real) |

## Editor visual

| Capacidad | Estado | Nota |
|---|---|---|
| Editor en navegador con vista previa en vivo | ✅ | Teléfono realista, vertical/horizontal, escala por alto |
| Páginas múltiples, swipe y puntos | ✅ | |
| Agregar/quitar/reordenar widgets | ✅ | Drag and drop, eliminar módulo en preview/ajustes/Supr con deshacer y confirmación si tiene datos |
| Redimensionar widgets | 🟡 | Tamaños 1x1–2x2; falta grilla fina tipo 12×6 |
| Plantillas | ✅ | 36 propias con aviso si pisan |
| Apariencia global/por página/por widget | ✅ | Acento, esquinas, densidad, fuente y superficie con preview en vivo |
| Smart Stack (varios widgets en un slot) | ✅ | Rotación automática, tap/swipe, indicadores; se arma en ajustes |
| Cambio automático de página por actividad | ⬜ | |
| Notificaciones en el panel | ✅ | Toast + vibración por SSE y centro persistente con leído/no leído |

## Widgets (~170 en la referencia, 98 en Deck KNJ)

| Familia | Estado | Nota |
|---|---|---|
| Este dispositivo (15): batería, conexión, memoria/núcleos, almacenamiento, pantalla, sistema, reloj, ping, orientación, GPS, wake lock, fullscreen, vibrar, linterna, sesión | ✅ | APIs del navegador; lo no expuesto se declara |
| Stats PC (14): CPU, RAM, disco, red, sistema, procesos, temperatura, GPU, batería PC, carga, uptime, proceso principal, tráfico, modelo CPU | ✅ | Etiquetados Servidor/Esta PC según modo |
| GPU, sensores, temperaturas | 🟡 | GPU NVIDIA vía nvidia-smi y temperatura CPU Linux/Windows best-effort; otros sensores faltan |
| Gráficos históricos y detalle CPU/GPU | 🟡 | Sparklines última hora CPU/RAM/red/batería + widget gráfico; detalle fino CPU/GPU falta |
| Ping y detalle de red | ✅ | Ping al agente, ping externo DNS+TCP y tráfico/IP de la PC |
| Control de procesos (matar, prioridad) | 🟡 | Terminar/matar/suspender/reanudar solo local con allowlist y confirmación; prioridad no |
| Cuotas de IA: uso, límites, aviso 80/100%, costo estimado | ✅ | Contador local por proveedor/modelo con tokens de la API, historial diario; falta pronóstico/reset de planes tipo Claude/Codex |
| Sesiones de IA: chat, historial, continuar/borrar | ✅ | Sesiones propias guardadas en el agente; sesiones locales de Claude Code/Codex/OpenCode/Cursor faltan |
| Permisos de IA desde el teléfono (permitir/denegar) | ✅ | Acciones sensibles propuestas por la IA quedan pendientes y se aprueban/rechazan en el panel |
| Estado de proveedores IA: semáforo, latencia, último error | ✅ | Ping a /models por proveedor configurado |
| GitHub: reviews y estado CI | ✅ | CI y reviews de repos públicos sin clave vía proxy |
| Router LLM local | 🟡 | Cualquier endpoint OpenAI-compatible local (Ollama/LM Studio) como proveedor; router entre modelos no |
| Media: ahora suena, radio por internet | ✅ | Radio con stream configurable; ahora suena vía Media Session donde se expone, honesto si no |
| Audio por aplicación, micrófono | ⬜ | |
| OBS y controles de sistema | ⬜ | |
| Atajos de app/URL, combinaciones de teclas, macros | ✅ | Combinaciones solo local con allowlist del dueño y comandos fijos por SO |
| Clima, calendarios, menciones Slack, horarios de oración | 🟡 | Clima, calendario y oración (Aladhan sin clave) sí; Slack no |
| Notas, checklist, pomodoro, temporizadores | ✅ | Notas, checklist, hábitos, pomodoro, cronómetro, temporizador, cuenta regresiva |
| Webhooks: valores y notificaciones | ✅ | Valor, botón POST, entrante por regla con secreto y saliente a hosts permitidos con reintento |
| Web sin clave: cripto, cotización, RSS, estado de sitio, GitHub | ✅ | Vía proxy del agente anti-SSRF, sin claves |
| Productividad extra: calculadora, conversor, QR, contraseñas, UUID, contador, dado/moneda, imagen | ✅ | Todo local en el dispositivo/agente |
| MQTT | ✅ | Cliente 3.1.1 propio: suscribir/publicar QoS 0/1, retained, TLS, reconexión; falta verificar contra broker real del dueño |
| Home Assistant: controles y dashboards | 🟡 | REST: descubrimiento, entidad, interruptor, luz con brillo, escena/script, clima; falta dashboard completo y verificar contra HA real |
| Reglas de automatización por actividad | 🟡 | Horario cron, webhook, umbral PC/dispositivo, cuota IA, sitio caído → acción/webhook/notificar/página/MQTT/HA, con aprobación opcional; falta actividad de app/ventana |
| Widgets propios KNJ: bots, CRM, prospección | 🟡 | Estado bots KNJ, salud IA KNJ (general) y accesos KNJ sí; CRM/prospección faltan |

## Idiomas y comunidad

| Capacidad | Estado | Nota |
|---|---|---|
| Interfaz en 25 idiomas | 🟡 | es/pt/en completos en panel/editor/widgets/plantillas; faltan 22 |
| Demo en vivo pública | ⬜ | |
| Add-ons de comunidad / widgets de terceros | ⬜ | Registro de widgets ya es expandible |
| Documentación de usuario completa | 🟡 | README sí; guías por tema no |

## Fases ordenadas

1. **Base sólida (hecha):** panel/editor/pairing/Coolify, datos de este
   dispositivo, teléfono realista en la vista previa.
2. **Agente local + app Android + conexión (hecha en v0.5.0):** scripts
   por SO con autostart, QR de pairing, mDNS, Tailscale detectado, USB
   adb reverse, app Android con APK debug en Actions, drag and drop y
   cambios sin refresh por SSE. Pendiente de verificar en vivo: escaneo
   QR y APK en teléfono real, agente en Windows/macOS reales.
3. **Catálogo de widgets y plantillas (hecha en v0.6.0):** 68 widgets
   reales en 7 categorías y 18 plantillas, paleta con buscador, proxy
   anti-SSRF para datos web sin clave, temporizadores compartidos.
4. **IA (hecha en v0.7.0):** proveedores OpenAI-compatibles con clave
   solo en el agente, chat y sesiones, cuotas con aviso 80/100% y costo
   estimado, semáforo de proveedores y aprobaciones desde el teléfono.
   Pendiente de esta fase: sesiones locales Claude Code/Codex y widgets
   de CRM/prospección KNJ.
5. **Automatización y casa (hecha en v0.8.0):** reglas en el agente
   (cron, webhook con secreto, umbral, cuota IA, sitio caído) con
   aprobación opcional e historial, MQTT 3.1.1 propio, Home Assistant
   REST con descubrimiento, 87 widgets y 21 plantillas. Pendiente de
   esta fase: gráficos, control de procesos, «ahora suena», audio por
   app/micrófono, combinaciones de teclas y radio; verificar MQTT/HA
   contra broker/HA reales del dueño.
6. **Distribución y escala (hecha en v0.9.0):** idiomas es/pt/en
   completos, layout por teléfono, multi-PC en Android, apariencia
   global/página/widget, Smart Stack, gráficos históricos, radio/ahora
   suena/ping externo/GitHub CI-reviews/oración/centro de notificaciones,
   control de procesos y teclas solo local, aviso de actualización y
   APK firmada documentada; 98 widgets y 36 plantillas.
7. **Lo que queda para paridad total:** instaladores .exe/.deb/app
   macOS con bandeja/menú, publicar APK firmada con el keystore del
   dueño, iOS nativa, los otros 22 idiomas, grilla fina 12×6, audio por
   aplicación/micrófono, OBS, fallback USB/Wi-Fi, sesiones locales
   Claude Code/Codex, CRM/prospección KNJ y verificación en hardware
   real (teléfono, Windows/macOS, MQTT/HA del dueño).
