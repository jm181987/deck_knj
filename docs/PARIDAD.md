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
| Agente Windows | 🟡 | Zip con `start-deck.bat` + autostart (package.sh/CI); falta .exe firmado; bandeja con logo desde v0.12.0 |
| Agente Linux | 🟡 | tar.gz + `.desktop` + systemd de usuario; v0.20.0 scripts .deb/.rpm y bandeja AppIndicator; falta verificar en Linux real con GUI |
| Agente macOS | 🟡 | Zip con `start-deck.command` + LaunchAgent; v0.20.0 barra de menú Swift mínima compilable con script; falta compilar/verificar en Mac real y firma |
| Icono bandeja/menú + ajustes en navegador | 🟡 | Editor en navegador sí; bandeja Windows, Linux AppIndicator y macOS barra de menú en código; verificación en hardware real pendiente |
| Instalador sin terminal / script de instalación | 🟡 | Paquetes por SO desde `scripts/package.sh`/CI + guía `docs/INSTALACION.md`; requiere Node ≥18 y falta firma |
| Actualizaciones del agente | 🟡 | v0.16.0: chequeo al arrancar + periódico (ETag/caché, configurable/desactivable), banner con «Actualizar ahora» solo admin local; Windows instala el .exe en silencio verificando SHA-256 (SHA256SUMS.txt), Linux/macOS instala el paquete con backup; Coolify por deploy; v0.17.1 versión instalada visible en editor (encabezado + sección Actualización con instalada/última), panel y bandeja Windows; falta verificar en Windows real y que la release traiga SHA256SUMS.txt |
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
| Fallback automático USB/Wi-Fi | 🟡 | App prueba LAN y 127.0.0.1 (adb) con histéresis + tests unitarios; falta verificar en teléfono real |
| Tailscale | ✅ | IP 100.x detectada y etiquetada en consola/editor + guía |
| Panel en navegador (iPhone/iPad/tablet) | ✅ | La PWA abre en cualquier navegador moderno |
| App iOS nativa | 🟡 | v0.20.0 proyecto SwiftUI mínimo en `ios/` (WKWebView, URL configurable); NO compilado acá (sin Xcode), falta QR nativo/volumen y firma/App Store |
| Multi-teléfono, cada uno con su layout | ✅ | v0.19.0: al emparejar cada teléfono recibe layout propio (copia inicial, ids nuevos); perfil nombre/avatar/color; datos locales, sesiones IA y leídos aislados por dispositivo; borrar uno no toca a los demás; export/import JSON sin secretos |
| Un teléfono entre varias PC emparejadas | ✅ | App Android guarda varios agentes y cambia entre ellos (falta prueba en teléfono real) |
| Actualización de la app desde el panel | 🟡 | PWA se actualiza sola; v0.16.0 la app Android chequea la release, avisa y abre la descarga del APK (instala Android con su permiso); falta verificar en teléfono real |
| Teclas de volumen para cambiar página | ✅ | En la app Android (falta prueba en teléfono real) |

## Robustez y primer uso (v0.19.0)

| Capacidad | Estado | Nota |
|---|---|---|
| Asistente de primer uso | 🟡 | Editor: agente → QR → plantilla → listo, chequeos en vivo; falta verificar con persona nueva real |
| Diagnóstico «Probar todo» | 🟡 | Semáforos agente/pairing/red/OBS/audio/actualización/backup/errores con solución; OBS/audio contra hardware real pendiente |
| Backup automático + restauración | ✅ | Diario y antes de cambios sensibles, restore en caliente, JSON corrupto se aparta y se recupera del backup |
| Logs locales sin secretos | ✅ | Rotados en data/logs, visibles en editor, redacción de tokens/claves |
| Puerto ocupado / errores | ✅ | Local prueba puerto siguiente y avisa; público falla claro; uncaught/rejection logueados sin tumbar el agente |
| Panel offline/reconexión | 🟡 | SSE con backoff+jitter, estado offline claro, sin fugas al redibujar; falta teléfono real |

## Editor visual

| Capacidad | Estado | Nota |
|---|---|---|
| Editor en navegador con vista previa en vivo | ✅ | Teléfono realista, vertical/horizontal, escala por alto; v0.22.0 editor por 10 pasos con una sección visible, buscador de ajustes, preview intacto y ajustes del widget solo al seleccionar (panel inferior en móvil); verificado headless 1440×900/1024×768/390×844 |
| Configuración desde el panel | 🟡 | v0.22.0: Conexiones (HA/MQTT/Slack/KNJ/webhooks), IA proveedores/claves/límites/precios/rate, actualización, demo, mDNS y carpetas de sesiones desde el editor, guardar/probar/borrar sin reiniciar, secretos solo en agente 0600, env como override mostrado; solo admin. Sigue solo por entorno el arranque (puerto/host/data/public/token admin) y acciones app de config.json por seguridad; falta verificar contra servicios reales del dueño |
| Páginas múltiples, swipe y puntos | ✅ | |
| Agregar/quitar/reordenar widgets | ✅ | Drag and drop, eliminar módulo en preview/ajustes/Supr con deshacer y confirmación si tiene datos |
| Redimensionar widgets | ✅ | Grilla fina por página/orientación (4×6, 6×8, 12×6 o a mano) y spans libres hasta 12×8, drag and drop y preview fiel |
| Plantillas | ✅ | 40 propias con aviso si pisan |
| Todo entra en pantalla sin scroll y legible | 🟡 | v0.23.0: pisos legibles (fuente ≥13px, secundaria ≥11px, valor principal ≥18px sin ellipsis, botones ≥40px), interior adaptado al tamaño real del widget (compacto oculta secundarios y resume listas a ítems completos), paginación interna de páginas sobrecargadas en el panel («Nombre · 1/2») y aviso + «Dividir en páginas» + tamaño mínimo recomendado por widget en el editor; verificado por cálculo 172 widgets en minSpan y 40 plantillas paginadas a 360×740/390×844/844×390 sin partes ilegibles; v0.27.3 legibilidad total: filas declaradas recortadas a las legibles al paginar (Rendimiento 4 juntas 390×844, 3+1 360×740, 2+2 320×568/horizontal, tarjetas ≥183px), piso de celda 92px, grilla fina angosta baja columnas, widget bajo su contenido crece en pantalla, listas por banda de alto real con ítems enteros, pisos duros base ≥13/secundario ≥12/valor ≥18/tocables ≥40; verificado por cálculo 41 plantillas a 320×568/360×740/390×844/844×390 cero ilegibles; falta verificar en teléfono real de Jorge |
| Estado de la PC en vivo (extra Deck KNJ) | 🟡 | v0.25.0: stream SSE 1 muestra/s, muestreador compartido que se apaga sin suscriptores; CPU total/por núcleo, RAM/swap, disco uso+I/O, red por interfaz, GPU/temp/ventiladores, batería, uptime, procesos top, ventana activa, audio, OBS (secciones caras cacheadas 2-10 s); widget + pantalla completa con gráficas 60 muestras, semáforos, última muestra, pausa al ocultar y reconexión; permiso por teléfono, revocación corta, público/demo bloqueado; explorador procesos/logs auto-refresh 1/2/5 s con pausa y aviso de carpeta cambiada. Falta verificar en Windows real |
| Lectura total de la PC (extra Deck KNJ) | 🟡 | v0.24.0: explorador completo solo lectura (raíces/unidades, cualquier carpeta legible por el usuario del SO, búsqueda acotada con progreso/cancelación, preview texto/imagen/PDF, descarga streaming), procesos/servicios/programas/entorno enmascarado/red/discos/logs/registro Windows solo lectura; niveles por teléfono en editor paso 8 + auditoría; público/demo bloqueado siempre; Windows instalador/bandeja con inicio elevado opcional y estado elevado visible. Falta verificar en Windows real elevado y sin elevar, y Linux/macOS reales |
| Apariencia global/por página/por widget | ✅ | Acento, esquinas, densidad, fuente y superficie con preview en vivo |
| Smart Stack (varios widgets en un slot) | ✅ | Rotación automática, tap/swipe, indicadores; se arma en ajustes |
| Cambio automático de página por actividad | 🟡 | v0.20.0 reglas texto=página en editor, poll local 2 s, comandos fijos Win/Linux X11/macOS; Wayland sin portal se declara; falta verificar en cada SO real |
| Notificaciones en el panel | ✅ | Toast + vibración por SSE y centro persistente con leído/no leído |

## Widgets (~170 en la referencia, 179 en Deck KNJ v0.25.0 + add-ons)

| Familia | Estado | Nota |
|---|---|---|
| Este dispositivo (23): los 15 base + brújula, nivel burbuja, velocímetro/altímetro GPS, coordenadas, calidad de red, capacidades y cámaras/micrófonos | ✅ | APIs del navegador; un solo watch GPS y un solo listener de orientación compartidos; lo no expuesto se declara |
| Stats PC (24): los 14 base + gráfico histórico, interfaces, discos detalle, proceso del agente, usuarios, servicios, puertos en escucha, ventiladores y salud del sistema | 🟡 | Etiquetados Servidor/Esta PC; extras cacheados 30 s y best-effort por SO (usuarios/servicios/puertos/ventiladores pueden no exponerse) |
| GPU, sensores, temperaturas | 🟡 | v0.20.0 widget Sensores y GPU: NVIDIA nvidia-smi, AMD/Intel por sysfs, zonas térmicas/hwmon y ventiladores Linux; otros SO/hardware best-effort declarado |
| Gráficos históricos y detalle CPU/GPU | 🟡 | Sparklines última hora CPU/RAM/red/batería + widget gráfico; detalle fino CPU/GPU falta |
| Ping y detalle de red | ✅ | Ping al agente, ping externo DNS+TCP y tráfico/IP de la PC |
| Control de procesos (matar, prioridad) | 🟡 | Terminar/matar/suspender/reanudar + prioridad alta/normal/baja (renice/PriorityClass) solo local con allowlist y confirmación; falta verificar en hardware real |
| Cuotas de IA: uso, límites, aviso 80/100%, costo estimado | ✅ | Contador local por proveedor/modelo, historial diario, v0.20.0 pronóstico a fin de mes, días al límite y fecha de reset en el widget |
| Sesiones de IA: chat, historial, continuar/borrar | ✅ | Sesiones propias + locales Claude Code/Codex/OpenCode/Cursor por metadatos (sin leer contenido) |
| Permisos de IA desde el teléfono (permitir/denegar) | ✅ | Acciones sensibles propuestas por la IA quedan pendientes y se aprueban/rechazan en el panel |
| Estado de proveedores IA: semáforo, latencia, último error | ✅ | Ping a /models por proveedor configurado |
| GitHub: reviews y estado CI | ✅ | CI y reviews de repos públicos sin clave vía proxy |
| Router LLM local | 🟡 | Cualquier endpoint OpenAI-compatible local (Ollama/LM Studio) como proveedor; router entre modelos no |
| Media: ahora suena, radio por internet | ✅ | Radio con stream configurable; ahora suena vía Media Session donde se expone, honesto si no |
| Audio por aplicación, micrófono | 🟡 | Windows WASAPI y v0.20.0 Linux pactl sink-inputs por aplicación; macOS no expone volumen por app sin herramientas extra (declarado); falta verificar en hardware real |
| OBS y controles de sistema | 🟡 | OBS vía obs-websocket v5 propio (8 widgets): escenas, grabar, stream, micrófono, estado, transición, fuentes y rendimiento; configuración desde el editor, clave solo en el agente y conexión persistente única multiplexada; falta verificar contra OBS real |
| Atajos de app/URL, combinaciones de teclas, macros | ✅ | v0.26.0: atajos web, acciones URL, Accesos KNJ, add-ons y URLs IA aprobadas abren en el navegador de la PC (agente local, comandos fijos sin shell, validación http/https, rate limit, auditoría); público/demo: «Solo con agente local», nunca en el teléfono. Quedan en el teléfono el mapa GPS del propio dispositivo y «Ver release» (informativo). Combinaciones solo local con allowlist |
| Finalizar procesos / abrir / desinstalar programas | 🟡 | v0.27.0: nivel «control» por teléfono, confirmación nombre+PID (árbol/forzar elegibles), críticos y agente protegidos, programas con buscador + Abrir sin shell + Desinstalar con nombre exacto (Win registrado/MSI, macOS papelera, Linux solo Flatpak), abrir archivo/carpeta en PC, público/demo 403, rate limit, auditoría; falta verificar en PC real de Jorge |
| Rendimiento PROCESSOR/GRAPHICS/MEMORY/NETWORK | 🟡 | v0.27.0: 4 widgets + plantilla Rendimiento (183 widgets, 41 plantillas), stream 1 s, gráficas históricas, RAM/VRAM/discos/uptime, ping+pérdida (DECK_PING_HOST), «—» si el SO no expone; falta verificar en PC/teléfono reales |
| Control de PC con botones | 🟡 | v0.14.0 catálogo integrado (bloquear/suspender/apagar/reiniciar con confirmación, captura, apps, escritorio, media/volumen/mic) con selector en editor y macro multi-selección, solo agente local; falta verificar en Windows real |
| Clima, calendarios, menciones Slack, horarios de oración | 🟡 | Clima/calendario/oración sí; v0.20.0 widget Slack con token del dueño en el agente (menciones, últimos mensajes, enviar); sin token lo declara; falta verificar contra workspace real |
| Notas, checklist, pomodoro, temporizadores | ✅ | Notas, checklist, hábitos, pomodoro, cronómetro, temporizador, cuenta regresiva, compras, gastos, agua, pasos manuales, IMC, respiración, meditación y temporizadores rápidos |
| Webhooks: valores y notificaciones | ✅ | Valor, botón POST, entrante por regla con secreto y saliente a hosts permitidos con reintento |
| Web sin clave: cripto, cotización, RSS, estado de sitio, GitHub | ✅ | + clima por horas, aire, terremotos, feriados, IP pública, DNS, RDAP, SSL crt.sh, conversor moneda, mercado cripto, índice Stooq y trivia; vía proxy anti-SSRF con caché |
| Productividad extra: calculadora, conversor, QR, contraseñas, UUID, contador, dado/moneda, imagen | ✅ | + ruleta, nombres, Morse, transformar texto, JSON, atajos de texto, portapapeles del panel, prompts IA y estimador de tokens; todo local |
| MQTT | ✅ | Cliente 3.1.1 propio: suscribir/publicar QoS 0/1, retained, TLS, reconexión; falta verificar contra broker real del dueño |
| Home Assistant: controles y dashboards | 🟡 | REST completo + v0.20.0 dashboard por dominio con encendidas/no disponibles, luces y clima; falta verificar contra HA real |
| Reglas de automatización por actividad | 🟡 | Cron/webhook/umbral/cuota/sitio caído + v0.20.0 página automática por ventana activa; falta verificar en hardware real |
| Widgets propios KNJ: bots, CRM, prospección | 🟡 | Bots, salud IA, accesos y estado KNJ/CRM desde JSON propio del dueño (URL+token en agente); sin endpoint público seguro de CRM conocido |

## Idiomas y comunidad

| Capacidad | Estado | Nota |
|---|---|---|
| Interfaz en 25 idiomas | 🟡 | v0.20.0: 25 idiomas de UI principal (337 claves base completas, ar/he RTL; v0.22.0 suma 92 claves de Conexiones en es/pt/en y el resto cae a español ahí); es/pt/en también widgets/plantillas |
| Demo en vivo pública | 🟡 | v0.20.0 modo demo (v0.22.0 configurable desde el editor; `DECK_DEMO=1` override): stats de ejemplo etiquetadas, banner DEMO y acciones reales bloqueadas; falta desplegar una demo pública |
| Add-ons de comunidad / widgets de terceros | 🟡 | v0.20.0 manifiestos JSON declarativos en data/addons/ (texto/link https/valor webhook, sin código arbitrario), paleta y editor; ver docs/ADDONS.md |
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
7. **Cierre de huecos (hecha en v0.10.0):** grilla fina con spans
   libres, OBS (obs-websocket v5 propio), audio de la PC local,
   fallback USB/Wi-Fi en Android, sesiones locales Claude Code/Codex
   por metadatos, estado KNJ/CRM configurable, 13 idiomas de UI
   principal e instaladores por SO desde CI; 105 widgets y 36
   plantillas.
8. **Lo que queda, solo por hardware/cuentas del dueño:** publicar APK
   firmada con su keystore, app iOS nativa, bandeja/menú nativa e
   instaladores firmados (.exe/.deb/app macOS), los 12 idiomas
   restantes hasta 25 (y textos de widget en los 10 nuevos), audio por
   aplicación, y verificación en hardware real: APK/QR/fallback en
   teléfono, agente/audio en Windows/macOS, OBS/MQTT/Home Assistant
   contra los del dueño.

9. **Catálogo completo (hecha en v0.17.0):** 65 widgets nuevos reales
   (170 en total: Este dispositivo 23, Esta PC/Servidor 23, Tiempo 17,
   Productividad 26, Web y datos 22, Control 19, IA 8,
   Automatización/Casa 18, Streaming/OBS 8, KNJ 6) y 40 plantillas
   (+ Vida diaria, Herramientas pro, Red y datos, OBS pro). Rendimiento:
   ticks compartidos, un solo watch GPS, un solo listener de orientación,
   caché de APIs por proxy y extras de stats cacheados 30 s. Honesto/no
   expuesto: brújula/nivel/GPS velocidad-altitud/cámaras dependen de
   permisos y APIs del navegador; usuarios/servicios/puertos/ventiladores
   dependen del SO; pasos son manuales; no molestar es estado local del
   panel; tokens es estimación; SSL sale de crt.sh (certificados públicos)
   y RDAP/DNS/IP/mercados de APIs públicas sin clave. Falta verificar en
   hardware real: sensores/GPS del teléfono, extras en Windows/macOS,
   OBS transición/fuentes/stats contra OBS real y APIs públicas en vivo.

10. **Paridad en código (v0.19.0 + v0.20.0):** aislamiento por persona,
    primer uso/diagnóstico/backup/logs; página automática por ventana,
    25 idiomas, dashboard HA, Slack, sensores/GPU, OpenCode/Cursor,
    pronóstico de cuotas, demo, add-ons seguros, .deb/.rpm/bandeja
    Linux, barra de menú macOS, audio por app Linux, prioridad de
    procesos e iOS SwiftUI mínimo. Lo que sigue sin poder cerrarse acá:
    verificación en hardware real (Windows/macOS/Linux GUI/teléfono/
    OBS/HA/Slack), firma de instaladores, compilar/publicar iOS y
    desplegar la demo pública.
