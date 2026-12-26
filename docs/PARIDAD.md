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
| Actualizaciones del agente | 🟡 | Coolify auto-despliega por webhook; agente local se actualiza a mano |
| Sin cuenta, sin nube, sin root | ✅ | Pairing local + token por teléfono |
| Deploy en servidor propio (Coolify) | ✅ | Extra de Deck KNJ, no está en la referencia |

## App del teléfono y conexión

| Capacidad | Estado | Nota |
|---|---|---|
| Panel pantalla completa en Android | ✅ | PWA instalable, wake lock |
| App Android nativa (APK) | 🟡 | App completa (conexión, QR, reconexión, volumen); APK debug en Actions, falta firmada/release |
| Conexión Wi-Fi con pairing | ✅ | Código de 6 dígitos de un solo uso |
| Pairing con QR + código de verificación | ✅ | QR propio en consola/editor, auto-pairing al escanear; falta verificar escaneo en teléfono real |
| Conexión USB (adb, depuración) | 🟡 | `adb reverse` desde el editor con detección; falta despertar al enchufar e instalar por USB |
| Fallback automático USB/Wi-Fi | ⬜ | |
| Tailscale | ✅ | IP 100.x detectada y etiquetada en consola/editor + guía |
| Panel en navegador (iPhone/iPad/tablet) | ✅ | La PWA abre en cualquier navegador moderno |
| App iOS nativa | ⬜ | |
| Multi-teléfono, cada uno con su layout | 🟡 | Varios teléfonos emparejados sí; layout compartido, no por teléfono |
| Un teléfono entre varias PC emparejadas | ⬜ | |
| Actualización de la app desde el panel | 🟡 | PWA se actualiza sola (SW versionado); APK no |
| Teclas de volumen para cambiar página | ✅ | En la app Android (falta prueba en teléfono real) |

## Editor visual

| Capacidad | Estado | Nota |
|---|---|---|
| Editor en navegador con vista previa en vivo | ✅ | Teléfono realista, vertical/horizontal, escala por alto |
| Páginas múltiples, swipe y puntos | ✅ | |
| Agregar/quitar/reordenar widgets | ✅ | Drag and drop en preview y páginas + botones antes/después |
| Redimensionar widgets | 🟡 | Tamaños 1x1–2x2; falta grilla fina tipo 12×6 |
| Plantillas | 🟡 | 18 propias con aviso si pisan; la referencia trae ~36 |
| Apariencia global/por página/por widget | ⬜ | Fuentes, tamaños, esquinas, superficies, presets |
| Smart Stack (varios widgets en un slot) | ⬜ | |
| Cambio automático de página por actividad | ⬜ | |
| Notificaciones en el panel | 🟡 | Toast de acciones; falta centro de notificaciones |

## Widgets (~170 en la referencia, 68 en Deck KNJ)

| Familia | Estado | Nota |
|---|---|---|
| Este dispositivo (15): batería, conexión, memoria/núcleos, almacenamiento, pantalla, sistema, reloj, ping, orientación, GPS, wake lock, fullscreen, vibrar, linterna, sesión | ✅ | APIs del navegador; lo no expuesto se declara |
| Stats PC (14): CPU, RAM, disco, red, sistema, procesos, temperatura, GPU, batería PC, carga, uptime, proceso principal, tráfico, modelo CPU | ✅ | Etiquetados Servidor/Esta PC según modo |
| GPU, sensores, temperaturas | 🟡 | GPU NVIDIA vía nvidia-smi y temperatura CPU Linux/Windows best-effort; otros sensores faltan |
| Gráficos históricos y detalle CPU/GPU | ⬜ | |
| Ping y detalle de red | 🟡 | Ping al agente y tráfico/IP de la PC; falta ping a hosts externos |
| Control de procesos (matar, prioridad) | ⬜ | |
| Cuotas de IA (Claude, Codex, Copilot y otros): uso, reset, pronóstico | ⬜ | Prioridad alta para KNJ |
| Sesiones de IA locales (Claude Code, Codex, OpenCode, Cursor…) | ⬜ | Estado, modelo, tokens, tiempo |
| Permisos de IA desde el teléfono (permitir/denegar/responder) | ⬜ | |
| GitHub: reviews y estado CI | ⬜ | |
| Router LLM local | ⬜ | |
| Media: ahora suena, radio por internet | 🟡 | Controles media/volumen sí; «ahora suena» y radio no |
| Audio por aplicación, micrófono | ⬜ | |
| OBS y controles de sistema | ⬜ | |
| Atajos de app/URL, combinaciones de teclas, macros | 🟡 | Atajo URL, acción allowlist y macro secuencial sí; combinaciones de teclas no |
| Clima, calendarios, menciones Slack, horarios de oración | 🟡 | Clima Open-Meteo sin clave y calendario del mes sí; Slack/oración no |
| Notas, checklist, pomodoro, temporizadores | ✅ | Notas, checklist, hábitos, pomodoro, cronómetro, temporizador, cuenta regresiva |
| Webhooks: valores y notificaciones | 🟡 | Valor webhook y botón webhook POST sí; notificaciones no |
| Web sin clave: cripto, cotización, RSS, estado de sitio, GitHub | ✅ | Vía proxy del agente anti-SSRF, sin claves |
| Productividad extra: calculadora, conversor, QR, contraseñas, UUID, contador, dado/moneda, imagen | ✅ | Todo local en el dispositivo/agente |
| MQTT | ⬜ | |
| Home Assistant: controles y dashboards | ⬜ | |
| Reglas de automatización por actividad | ⬜ | |
| Widgets propios KNJ: bots, CRM, prospección | 🟡 | Estado bots KNJ y accesos KNJ sí; CRM/prospección faltan |

## Idiomas y comunidad

| Capacidad | Estado | Nota |
|---|---|---|
| Interfaz en 25 idiomas | ⬜ | Hoy solo español; primero es/pt/en |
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
4. **IA KNJ:** cuotas y sesiones de Claude/Codex, permisos desde el
   teléfono, widgets de CRM/prospección KNJ.
5. **PC completa y automatización:** gráficos, control de procesos,
   «ahora suena», audio por app/micrófono, combinaciones de teclas,
   notificaciones, reglas, MQTT, Home Assistant, radio.
6. **Distribución y escala:** instaladores empaquetados, APK firmada,
   actualizaciones, layout por teléfono, multi-PC, grilla fina,
   apariencia por widget, Smart Stack, idiomas es/pt/en y luego más.
