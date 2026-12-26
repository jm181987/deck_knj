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
| Agente Windows | 🟡 | Node corre en Windows; falta instalador y arranque al iniciar sesión |
| Agente Linux | 🟡 | Node corre; faltan paquetes .deb/.rpm/tar.gz |
| Agente macOS | 🟡 | Node corre; falta app de barra de menú |
| Icono bandeja/menú + ajustes en navegador | 🟡 | Editor en navegador sí; bandeja no |
| Instalador sin terminal / script de instalación | ⬜ | Hoy: clonar repo + `npm start` |
| Actualizaciones del agente | 🟡 | Coolify auto-despliega por webhook; agente local se actualiza a mano |
| Sin cuenta, sin nube, sin root | ✅ | Pairing local + token por teléfono |
| Deploy en servidor propio (Coolify) | ✅ | Extra de Deck KNJ, no está en la referencia |

## App del teléfono y conexión

| Capacidad | Estado | Nota |
|---|---|---|
| Panel pantalla completa en Android | ✅ | PWA instalable, wake lock |
| App Android nativa (APK) | 🟡 | Wrapper WebView en `android/` sin compilar; falta APK firmada |
| Conexión Wi-Fi con pairing | ✅ | Código de 6 dígitos de un solo uso |
| Pairing con QR + código de verificación | ⬜ | |
| Conexión USB (adb, depuración) | ⬜ | Despertar/abrir panel al conectar, instalar app por USB |
| Fallback automático USB/Wi-Fi | ⬜ | |
| Tailscale | 🟡 | Funciona si el agente escucha en la red Tailscale; falta guía/detección |
| Panel en navegador (iPhone/iPad/tablet) | ✅ | La PWA abre en cualquier navegador moderno |
| App iOS nativa | ⬜ | |
| Multi-teléfono, cada uno con su layout | 🟡 | Varios teléfonos emparejados sí; layout compartido, no por teléfono |
| Un teléfono entre varias PC emparejadas | ⬜ | |
| Actualización de la app desde el panel | 🟡 | PWA se actualiza sola (SW versionado); APK no |
| Teclas de volumen para cambiar página | ⬜ | Requiere app nativa |

## Editor visual

| Capacidad | Estado | Nota |
|---|---|---|
| Editor en navegador con vista previa en vivo | ✅ | Teléfono realista, vertical/horizontal, escala por alto |
| Páginas múltiples, swipe y puntos | ✅ | |
| Agregar/quitar/reordenar widgets | ✅ | Botones antes/después; falta arrastrar y soltar |
| Redimensionar widgets | 🟡 | Tamaños 1x1–2x2; falta grilla fina tipo 12×6 |
| Plantillas | 🟡 | 5 propias; la referencia trae ~36 |
| Apariencia global/por página/por widget | ⬜ | Fuentes, tamaños, esquinas, superficies, presets |
| Smart Stack (varios widgets en un slot) | ⬜ | |
| Cambio automático de página por actividad | ⬜ | |
| Notificaciones en el panel | 🟡 | Toast de acciones; falta centro de notificaciones |

## Widgets (~170 en la referencia, 21 en Deck KNJ)

| Familia | Estado | Nota |
|---|---|---|
| Este dispositivo: batería, conexión, memoria/núcleos, almacenamiento, pantalla, sistema, reloj | ✅ | APIs del navegador; lo no expuesto se declara |
| Stats PC: CPU, RAM, disco, red, sistema, procesos | ✅ | Etiquetados Servidor/Esta PC según modo |
| GPU, sensores, temperaturas | ⬜ | NVIDIA/AMD/Intel, LibreHardwareMonitor |
| Gráficos históricos y detalle CPU/GPU | ⬜ | |
| Ping y detalle de red | ⬜ | |
| Control de procesos (matar, prioridad) | ⬜ | |
| Cuotas de IA (Claude, Codex, Copilot y otros): uso, reset, pronóstico | ⬜ | Prioridad alta para KNJ |
| Sesiones de IA locales (Claude Code, Codex, OpenCode, Cursor…) | ⬜ | Estado, modelo, tokens, tiempo |
| Permisos de IA desde el teléfono (permitir/denegar/responder) | ⬜ | |
| GitHub: reviews y estado CI | ⬜ | |
| Router LLM local | ⬜ | |
| Media: ahora suena, radio por internet | 🟡 | Controles media/volumen sí; «ahora suena» y radio no |
| Audio por aplicación, micrófono | ⬜ | |
| OBS y controles de sistema | ⬜ | |
| Atajos de app/URL, combinaciones de teclas, macros | 🟡 | Atajo URL y acción allowlist sí; teclas/macros no |
| Clima, calendarios, menciones Slack, horarios de oración | ⬜ | |
| Notas, checklist, pomodoro, temporizadores | 🟡 | Notas/checklist/pomodoro sí; temporizadores generales no |
| Webhooks: valores y notificaciones | 🟡 | Valor webhook sí; notificaciones no |
| MQTT | ⬜ | |
| Home Assistant: controles y dashboards | ⬜ | |
| Reglas de automatización por actividad | ⬜ | |
| Widgets propios KNJ: bots, CRM, prospección | ⬜ | Diferencial KNJ, no está en la referencia |

## Idiomas y comunidad

| Capacidad | Estado | Nota |
|---|---|---|
| Interfaz en 25 idiomas | ⬜ | Hoy solo español; primero es/pt/en |
| Demo en vivo pública | ⬜ | |
| Add-ons de comunidad / widgets de terceros | ⬜ | Registro de widgets ya es expandible |
| Documentación de usuario completa | 🟡 | README sí; guías por tema no |

## Fases ordenadas

1. **Base sólida (en curso):** panel/editor/pairing/Coolify, datos de este
   dispositivo, teléfono realista en la vista previa.
2. **IA KNJ:** cuotas y sesiones de Claude/Codex, permisos desde el
   teléfono, widgets de bots/CRM/prospección KNJ.
3. **PC completa:** GPU/sensores, gráficos, ping, control de procesos,
   «ahora suena», audio por app/micrófono, macros y combinaciones de teclas.
4. **Automatización y hogar:** notificaciones, reglas, MQTT, Home Assistant,
   clima/calendario/temporizadores/radio.
5. **Distribución:** instaladores Windows/Linux/macOS con arranque al
   iniciar sesión, APK firmada, USB/adb, QR de pairing, actualizaciones.
6. **Escala:** layout por teléfono, multi-PC, grilla fina, arrastrar y
   soltar, apariencia por widget, Smart Stack, idiomas es/pt/en y luego más.
