# Deck KNJ

Panel táctil propio de KNJ: convertí un teléfono Android viejo en una
pantalla de control para tu PC — stats en vivo, botones de acción, media,
notas, pomodoro y más — con un agente liviano en la computadora y un editor
visual en el navegador.

**Sin cuentas y sin dependencias.** El agente es Node.js puro (>= 18)
usando solo la librería estándar. Corre en tu red local o desplegado en
tu propio servidor con Coolify (ver «Deploy en Coolify»).

**Privacidad:** local-first, sin nube de KNJ, sin analítica ni
suscripción. Qué queda en tu PC, qué sale de ella (IA solo si configurás
un proveedor, chequeo de actualizaciones en GitHub, widgets/conexiones que
activás), permisos por teléfono y cómo borrar todo:
[public/privacidad.html](public/privacidad.html), servida por el propio
agente y la demo en `/privacidad`.

> Hecho desde cero por Jorge Marquez / KNJ, inspirado en el concepto de
> «teléfono viejo como panel de escritorio». No usa código ni marca de
> ningún otro proyecto. Licencia MIT.
>
> **Meta:** llegar a hacer todo lo que hace
> [PhoneBox](https://github.com/ersinkoc/phonebox). El checklist completo
> de capacidades, estado y fases está en [docs/PARIDAD.md](docs/PARIDAD.md).

## Qué trae

### v0.27.0 — finalizar procesos, abrir/desinstalar programas y rendimiento

Nuevo nivel de permiso por teléfono **«Lectura + descarga + control»**
(editor → Permisos de la PC; quien tenía descarga no gana control solo).
Con ese nivel, y siempre con confirmación en el teléfono:

- **Finalizar procesos**: botón por proceso en el explorador (Procesos) y
  en el widget «Procesos detalle». Confirmación con nombre + PID,
  elegir árbol completo o solo el proceso, y forzar o pedir cierre.
  Procesos críticos del sistema y el propio agente están protegidos;
  antes de matar se re-verifica que el PID siga siendo ese programa.
  Si el SO deniega, error exacto con cómo elevar el agente.
- **Abrir programas**: en Programas instalados, buscador + botón Abrir.
  Se resuelve el ejecutable/acceso directo registrado (sin shell, sin
  comandos arbitrarios desde el panel). También «Abrir en la PC» para
  archivo/carpeta del explorador con la app predeterminada; si es
  ejecutable/script, exige escribir el nombre exacto.
- **Desinstalar programas**: confirmación fuerte escribiendo el nombre
  exacto. Windows ejecuta el desinstalador registrado parseado sin
  shell (MSI pasa a `msiexec /X GUID`); silencioso solo si lo elegís y
  el programa lo declara. macOS mueve la .app a la papelera
  (recuperable). Linux: solo Flatpak; paquetes del sistema no se tocan
  (se declara en la lista). Programas del sistema protegidos. El panel
  muestra progreso/resultado y refresca la lista.

Seguridad: solo agente local y dispositivos pareados con nivel control;
público/demo/servidor responde 403; límite de acciones por minuto;
auditoría completa (quién/qué/cuándo/resultado) en Permisos de la PC;
la automatización y la IA no pueden saltear las confirmaciones.

**Rendimiento estilo captura**: 4 widgets nuevos (**183 en total**) y
plantilla **«Rendimiento»** (41 plantillas) con tarjetas oscuras
redondeadas PROCESSOR (turquesa), GRAPHICS (verde), MEMORY (violeta) y
NETWORK (naranja), alimentadas por el stream de 1 s: modelo y % grande
de CPU/GPU con temperatura (y watts en GPU), gráficas históricas con
relleno, RAM/VRAM usada/total con barras, discos con % y barras,
uptime, bajada/subida con gráfica doble y ping + pérdida % (destino
configurable con `DECK_PING_HOST`, por defecto 1.1.1.1, chequeo cada
5 s con timeout). Lo que el SO no expone se muestra «—», nunca
inventado.

### v0.26.0 — los atajos web abren en la PC, no en el teléfono
Al tocar un atajo web en el panel, el agente local abre la URL en el
navegador predeterminado de la PC (Windows `rundll32`, macOS `open`,
Linux `xdg-open`; comandos fijos sin shell) y el widget avisa
«Abriendo en la PC…» / «Abierta en la PC» o el error exacto. Lo mismo
para acciones personalizadas tipo URL, Accesos KNJ, enlaces de add-ons
y URLs aprobadas de la IA. Solo http/https, sin credenciales embebidas,
límite de longitud y de aperturas por minuto, solo dispositivos
pareados/admin, con auditoría en el log del agente. En modo
público/demo/servidor no se abre nada (ni en el servidor ni en el
teléfono): «Solo con agente local». Excepciones documentadas que quedan
en el teléfono: el mapa de coordenadas GPS del propio teléfono y el
enlace informativo «Ver release».

### v0.25.0 — estado de la PC en tiempo real (1 muestra por segundo)
Sí: ahora el status de la PC es en vivo de verdad. El agente local
muestrea **una vez por segundo** (muestreador compartido: todos los
teléfonos ven la misma muestra, no hay un polling por cliente) y empuja
cada muestra por SSE (`GET /api/pc/live/stream`); sin suscriptores, el
muestreo se apaga solo. Se ve: CPU total y por núcleo, RAM y swap,
disco (uso + lectura/escritura), red subida/bajada por interfaz, GPU,
temperatura y ventiladores si el SO los expone, batería, tiempo
encendida, procesos top por CPU y por RAM, ventana activa, audio/
volumen y OBS si está conectado. Las secciones caras (procesos en
Windows/macOS, ventana activa, audio, OBS, GPU, batería) se refrescan
cada 2-10 s dentro del colector; la muestra sale cada 1 s igual.

Widget nuevo **«Estado de la PC en vivo»** (**179 widgets**): resumen
con gráfica del último minuto y, al tocar «Ver en vivo», pantalla
completa con tarjetas, semáforos, gráficas de las últimas 60 muestras,
hora de la última muestra y estado conectado/desconectado. Pausa
manual y automática cuando el panel queda oculto; reconexión
automática con backoff. Mismo permiso por teléfono que la lectura de
la PC (editor → Permisos de la PC); revocar el nivel corta el stream
en la muestra siguiente. En servidor/Coolify y demo nunca hay stream
del servidor. En el explorador, **Procesos** y **Logs** se
auto-actualizan cada 1/2/5 s (configurable, con pausa, sin perder
filtro ni scroll) y la carpeta abierta avisa si cambió.


### v0.24.0 — el agente lee lo que sea de tu PC (solo lectura)
El agente **local** puede leer todo lo que tu usuario del sistema puede
leer, sin límite artificial de carpetas: explorador completo (unidades y
raíz, cualquier carpeta, búsqueda por nombre recursiva acotada con
progreso y cancelación, metadatos, preview de texto/código/logs/JSON/CSV/
Markdown, imágenes y PDF, descarga al teléfono por streaming), procesos
con detalle, servicios, programas instalados, variables de entorno del
agente (valores sensibles enmascarados salvo que actives mostrarlos), red
e interfaces/puertos, discos, logs/eventos del sistema y, en Windows,
registro en solo lectura. Widgets nuevos: Explorador de la PC, Procesos
detalle, Programas instalados, Variables de entorno, Logs del sistema y
Registro de Windows (**178 widgets** en total).

Permisos claros en el editor, paso **8 «Permisos de la PC»**: cada
teléfono pareado tiene nivel **Sin acceso** (defecto) / **Solo lectura
total** / **Lectura + descarga**; el dueño lo activa en un clic (o para
todos de una vez), se revoca al instante y cada lectura/descarga queda en
la **auditoría** visible en el editor (quién, qué, cuándo). Es **solo
lectura**: desde el explorador no se borra ni se edita nada. En modo
público (Coolify) y en demo **nunca** hay acceso a archivos del servidor.

Lo que el SO deniega se dice tal cual («Sin permiso del sistema») con cómo
elevar: en Windows el instalador ofrece, desmarcado por defecto, iniciar
Deck KNJ como administrador al iniciar sesión (tarea programada con
privilegios, pide UAC al crearla) y la bandeja permite reiniciar como
administrador; el editor muestra si el agente corre elevado o no. Sin
elevar lee lo de tu usuario; elevado lee también lo protegido (otros
usuarios, logs de seguridad, claves del registro restringidas). En
Linux/macOS, correr el agente como root/sudo tiene el mismo efecto y los
mismos cuidados: solo activalo si es tu equipo y tu red.

### v0.20.0 — perfecto e individual para cada persona
Cada persona instala su agente y empareja su teléfono: al emparejar recibe
su layout propio (copia inicial independiente) y un perfil con
nombre/avatar/color. Notas, tareas, gastos, sesión IA y leídos quedan
aislados por dispositivo; borrar un teléfono no toca a los demás.
Exportá/importá tu configuración en JSON (sin tokens ni claves) para
mudarte de PC. El editor trae asistente de primer uso, «Probar todo» con
semáforos, backups locales automáticos con restauración y logs sin
secretos. Si el puerto local está ocupado, el agente prueba el siguiente
y avisa.

- **Agente** (Windows / Linux / macOS): sirve el panel, el editor y la API.
- **Panel táctil (PWA instalable en Android)**: pantalla completa, pantalla
  siempre encendida (wake lock), páginas con swipe y puntos, grilla
  responsive vertical/horizontal, tema oscuro KNJ, datos en vivo cada 2 s.
- **Editor visual**: páginas CRUD, agregar/quitar/reordenar widgets, tamaño libre (ancho×alto, ej. 4x2) y grilla fina por página y orientación (presets 4×6, 6×8, 12×6 o columnas/filas a mano), paleta con buscador y categorías colapsables,
  **40 plantillas** listas (incluye Vida diaria, Herramientas pro,
  Red y datos y OBS pro de v0.17.0; aplicar una nunca pisa una página sin avisar), vista previa en
  vivo en un teléfono realista (vertical/horizontal, se escala al alto de
  la ventana), pairing y dispositivos.
- **Datos de sistema = este dispositivo**: batería, conexión, memoria y
  núcleos, almacenamiento de la app, pantalla y plataforma salen de las
  APIs del navegador del teléfono que usa la app, **no del servidor**.
  Lo que el navegador no expone (uso de CPU en vivo, RAM usada, procesos
  del teléfono) no se inventa: el widget lo dice. Los widgets del agente
  quedan como opción separada y etiquetada «Servidor» (en Coolify) o
  «Esta PC» (agente local): CPU, RAM, disco, red, sistema y procesos.
- **170 widgets reales** en 10 categorías, sin relleno falso (lo que no se
  puede medir se declara en el widget):
  - *Este dispositivo* (23): reloj, batería, conexión, memoria/núcleos,
    almacenamiento, pantalla, sistema, ping, orientación, GPS, pantalla
    encendida, pantalla completa, vibrar, linterna, sesión, brújula,
    nivel burbuja, velocímetro/altímetro GPS, coordenadas, calidad de red,
    capacidades del navegador y cámaras/micrófonos enumerados.
  - *Esta PC / Servidor* (23): CPU, RAM, disco, red, sistema, procesos,
    temperatura, GPU NVIDIA, batería PC, carga, uptime, proceso principal,
    tráfico, modelo CPU, gráfico histórico, interfaces, discos detalle,
    proceso del agente, usuarios conectados, servicios activos, puertos en
    escucha, ventiladores (si el SO los expone) y salud del sistema.
  - *Tiempo* (17): fecha, cronómetro, temporizador, cuenta regresiva,
    hora mundial, calendario, progreso del año, pomodoro, horarios de
    oración, sol hoy calculado, fase lunar, progreso de día/semana/mes,
    edad exacta, días entre fechas y semana laboral.
  - *Productividad* (26): notas, checklist, hábitos, contador, dado,
    moneda, calculadora, conversor, contraseñas, UUID, QR, imagen, texto,
    pila inteligente, lista de compras, gastos de hoy, agua diaria, pasos
    manuales, IMC, respiración guiada, meditación, ruleta de decisiones,
    generador de nombres, Morse, transformar texto y formatear JSON.
  - *Web y datos* (22, APIs públicas sin clave vía proxy anti-SSRF):
    clima y clima por horas, calidad del aire, terremotos USGS, feriados,
    IP pública, DNS, RDAP de dominio, vencimiento SSL vía crt.sh,
    conversor de moneda, mercado cripto, índice Stooq, trivia, cripto,
    cotización, RSS, estado de sitio, GitHub repo/CI/PRs, ping externo y
    valor webhook.
  - *Control* (19): atajo web, acción/macro PC, media/volumen, play/pausa,
    volumen, webhook POST, portapapeles, compartir, radio, ahora suena,
    control de procesos, atajos de teclado, audio PC, volumen rápido,
    atajos de texto, portapapeles del panel, no molestar local y
    temporizadores rápidos.
  - *IA* (8): chat, cuota/uso, estado de proveedores, sesiones,
    aprobaciones, sesiones locales Claude Code/Codex, biblioteca de
    prompts y estimador honesto de tokens.
  - *Automatización / Casa* (18): reglas e historial, ejecutar regla,
    notificaciones y centro, MQTT estado/valor/publicar/interruptor,
    Home Assistant estado/entidad/interruptor/luz/escena/clima/resumen,
    valores webhook y resumen de reglas.
  - *Streaming / OBS* (8): escenas, grabar, stream, micrófono, estado,
    transición, fuentes de audio y rendimiento OBS vía obs-websocket v5
    con una sola conexión persistente; configuración desde el editor y
    contraseña solo en el agente.
  - *KNJ* (6): bots, IA KNJ, accesos, estado KNJ/CRM, salud de sitios KNJ
    y versión/release Deck KNJ.
  Los widgets web leen a través de `GET /api/proxy` del agente (evita CORS;
  bloquea localhost y rangos privados, anti-SSRF) y comparten
  temporizadores, un solo watch GPS, un solo listener de orientación y
  caché de APIs: 170 widgets no son 170 intervalos ni sockets.
- **Seguridad**: pairing con código de un solo uso + token por teléfono;
  acciones solo desde una allowlist que define el dueño en un archivo;
  editor completo solo desde localhost o con token admin. En modo público
  (`DECK_PUBLIC=1`, Coolify) localhost ya no da admin: todo exige token.
- **App Android nativa** en `android/`: pantalla de conexión con escaneo
  de QR, pantalla siempre encendida, reconexión automática y teclas de
  volumen para cambiar de página. El APK debug se compila en GitHub
  Actions en cada push (artefacto `deck-knj-debug-apk`); ver
  `android/README.md`. La PWA instalable sigue funcionando igual.
- **Conexión completa**: Wi-Fi con QR de pairing (en consola y editor),
  descubrimiento mDNS/Bonjour (`_deck-knj._tcp.local`), Tailscale
  detectado automáticamente y USB vía `adb reverse` desde el editor.
- **Interfaz moderna KNJ**: superficies con profundidad, bordes
  luminosos, acento azul/cian, iconos SVG propios uniformes (sin emojis),
  micro-interacciones y foco visible, sin perder densidad en vertical.
- **Drag and drop + eliminar módulos + cambios sin refresh**: ordená
  widgets y páginas arrastrando en el editor; eliminá un módulo desde la
  vista previa (botón al seleccionar o tecla Supr, con confirmación si
  tiene notas/tareas) o desde sus ajustes, con **Deshacer** por unos
  segundos; borrar páginas también tiene deshacer. Cada cambio se
  autoguardada y el panel del teléfono se actualiza solo por SSE, sin
  tocar refresh y preservando
  página, notas, tareas y pomodoro.

## Cómo correr el agente

Requisito: [Node.js](https://nodejs.org) 18 o más nuevo.

```bash
git clone https://github.com/jm181987/deck_knj.git
cd deck_knj
npm start
```

O con doble clic, sin terminal: **`start-deck.bat`** (Windows),
**`start-deck.command`** (macOS) o **`./start-deck.sh`** (Linux).
Verifican que Node esté y sea 18+ antes de arrancar.

**Arranque automático al iniciar sesión** (opcional):

- Windows: `powershell -ExecutionPolicy Bypass -File scripts\autostart-windows.ps1`
  (acceso directo en la carpeta Inicio).
- Linux: `bash scripts/autostart-linux.sh` (systemd de usuario).
- macOS: `bash scripts/autostart-macos.sh` (LaunchAgent).

Al arrancar, la consola muestra las URLs por tipo de conexión, el código
de pairing y un **QR** para escanear con el teléfono:

```
Deck KNJ — agente en marcha
  Panel/editor (Wi-Fi): http://192.168.1.50:8766   (editor: …/editor)
  Panel/editor (Tailscale): http://100.101.102.103:8766
  Panel/editor (Esta PC): http://127.0.0.1:8766
  mDNS: mi-pc.local y _deck-knj._tcp.local (puerto 8766)
  Código de pairing (un solo uso): 123456
  Escaneá con la cámara del teléfono o la app Deck KNJ:
  █▀▀▀▀▀█ …
```

La primera vez se crea `data/config.json` (tu configuración) y
`data/state.json` (dispositivos y hashes de tokens). Esa carpeta no va a git.

> Windows puede pedir permiso de firewall la primera vez: permití el acceso
> en **redes privadas** para que el teléfono pueda conectar.

## Conectar el teléfono

**Wi-Fi con QR (recomendado):** teléfono y PC en la misma red. Escaneá
el QR de la consola del agente o del editor («Acceso y teléfono») con la
cámara o con la app Deck KNJ: abre el panel y empareja solo. También
podés abrir la URL Wi-Fi a mano e ingresar el código de 6 dígitos.

**App Android:** descargá el APK debug desde GitHub Actions (artefacto
`deck-knj-debug-apk` de la última corrida de «Android APK»), instalalo y
escaneá el QR o pegá la URL. Queda guardada; si se corta, reintenta sola.
Teclas de volumen = página siguiente/anterior. El botón ⚙ cambia de agente.

**PWA:** en Chrome del teléfono, menú → **«Instalar app»**. Pantalla
completa, icono propio y wake lock, sin APK.

**USB sin Wi-Fi:** con depuración USB activada y
[Android platform-tools](https://developer.android.com/tools/releases/platform-tools)
instalado en la PC, en el editor → «Acceso y teléfono» tocá **Activar USB
(adb reverse)**. En el teléfono abrí `http://127.0.0.1:8766` (o esa URL
en la app): el tráfico va por el cable.

**Tailscale:** si la PC y el teléfono están en tu tailnet, el agente
detecta la IP `100.x` y la muestra como URL Tailscale (también en el
editor). Usá esa URL en la app o el navegador, desde cualquier red.

**Descubrimiento mDNS:** en modo local el agente se anuncia como
`_deck-knj._tcp.local` y `<equipo>.local` (Bonjour). Se apaga con
`DECK_MDNS=0`. En modo público (Coolify) no se anuncia.

Para emparejar otro teléfono: en el editor hay QR y código nuevos, o
reiniciá el agente. Cada código sirve **una sola vez**. Varios teléfonos
pueden estar emparejados a la vez; se revocan desde el editor.

## Editor

Abrí `http://127.0.0.1:8766/editor` en la PC. Desde ahí:

- Creás/borrás/renombrás páginas y agregás widgets con su tamaño y props.
- **Arrastrás para ordenar**: widgets desde el asa ⠿ en la vista previa y
  páginas desde el asa en la lista, con indicador de dónde cae (mouse y
  touch). Los botones Antes/Después siguen como alternativa.
- **Autoguardado en vivo**: cada cambio se guarda solo y el panel del
  teléfono se actualiza al instante por SSE, sin refresh.
- Aplicás cualquiera de las **40 plantillas**; si ya existe una página con
  ese nombre, el editor pregunta si reemplazarla o agregarla como copia.
- La paleta tiene **buscador** y categorías colapsables para encontrar
  rápido entre los 170 widgets.
- La vista previa es un teléfono realista: alterná **Vertical/Horizontal**;
  se renderiza a tamaño lógico real (390×844) y se escala solo lo
  necesario para caber: texto legible como en el panel real.
- Ves la **vista previa en vivo** con datos reales.
- Ves el código de pairing y revocás teléfonos emparejados.
- Todo persiste en `data/config.json`; el botón Guardar fuerza el guardado.

Desde otro equipo, el editor pide el **token admin** (el que se mostró una
sola vez al primer arranque, o el valor de `DECK_ADMIN_TOKEN` si lo
fijaste por entorno).

## Deploy en Coolify (deck.knjpro.site)

Deck KNJ también puede vivir en tu servidor, detrás del proxy HTTPS de
Coolify, para abrir el panel desde cualquier lado e instalar la PWA con
HTTPS de verdad.

> **Qué mide cada cosa:** los widgets de «Este dispositivo» (batería,
> conexión, memoria/núcleos, almacenamiento de la app, pantalla, sistema)
> leen el **teléfono que usa la app** vía APIs del navegador, igual en
> Coolify que en local. Límites reales: el navegador no expone uso de CPU
> en vivo, RAM usada ni procesos del teléfono, y el almacenamiento es la
> cuota web de esta app, no el disco entero; si una API no existe en ese
> navegador, el widget muestra «no disponible». Los widgets etiquetados
> «Servidor» sí miden el contenedor de Coolify y son opcionales (fuera de
> las plantillas por defecto); las acciones/media se ejecutarían en el
> contenedor (en la práctica no sirven ahí). Para stats y control de
> **tu PC**, la vía sigue siendo el agente local (`npm start` en la PC),
> donde esos widgets se etiquetan «Esta PC».

### Paso a paso

1. En Coolify: **+ New → Application** y elegí el repositorio GitHub
   `jm181987/deck_knj`, rama `main`.
2. **Build Pack: Dockerfile** (el repo ya trae uno: `node:22-alpine`,
   usuario no-root, healthcheck a `/api/health`).
3. **Ports Exposes: `8766`**.
4. **Domain: `https://deck.knjpro.site`** (el DNS tiene que apuntar al
   servidor de Coolify; el certificado lo emite Coolify/Traefik).
5. **Persistent Storage**: agregá un volumen con **mount path `/app/data`**.
   Ahí viven `config.json` (páginas/allowlist) y `state.json` (teléfonos
   emparejados y hashes de tokens). Sin volumen, cada redeploy pierde el
   pairing y tus páginas.
6. **Environment Variables**:

   | Variable | Valor | Para qué |
   |---|---|---|
   | `DECK_PUBLIC` | `1` | Modo público: nadie es admin por IP/loopback detrás del proxy; editor y API exigen token |
   | `DECK_ADMIN_TOKEN` | un secreto largo tuyo (32+ caracteres aleatorios) | Token admin del editor, sin cazarlo en logs |
   | `DECK_PUBLIC_URL` | `https://deck.knjpro.site` | URL que se muestra en logs y editor al emparejar |
   | `PORT` | `8766` | Puerto interno (ya es el default de la imagen) |
   | `DATA_DIR` | `/app/data` | Carpeta de datos (ya es el default de la imagen) |

   La imagen ya trae `PORT`, `HOST=0.0.0.0`, `DATA_DIR` y `DECK_PUBLIC=1`
   por defecto; igual dejalos explícitos en Coolify para que se vea la
   configuración. `DECK_ADMIN_TOKEN` sí o sí lo tenés que cargar vos.
7. **Deploy**. Cuando el healthcheck dé verde, abrí
   `https://deck.knjpro.site/editor`, pegá el `DECK_ADMIN_TOKEN` y ahí ves
   el **código de pairing** (también sale en los logs del contenedor al
   arrancar, y se puede regenerar desde el editor).
8. En el teléfono abrí `https://deck.knjpro.site`, ingresá el código y
   **«Instalar app»** desde Chrome. Con HTTPS la PWA se instala completa
   (pantalla completa, icono, wake lock).

### Seguridad en modo público

- Abiertos sin token: solo `/api/health`, los archivos estáticos del
  panel/editor, `POST /api/pair` (exige el código de un solo uso; 5 fallos
  bloquean 5 minutos) y webhooks con su secreto configurado.
- Todo lo demás (stats, config, widgets, plantillas, pairing, dispositivos,
  acciones, media) exige token de dispositivo o admin.
- El token admin se guarda **solo como hash** en `/app/data/state.json`.
  **Rotarlo:** cambiá `DECK_ADMIN_TOKEN` en Coolify y redeployá; el token
  anterior deja de valer al arrancar. Quitar la variable **no** lo revoca:
  para revocarlo, fijá uno nuevo.
- Hacé backup del volumen `/app/data` si te importan las páginas y los
  teléfonos emparejados.

### Configuración desde el panel (v0.22.0)

Todo se configura desde el editor, sin tocar el entorno: paso
**Conexiones** (Home Assistant, MQTT, Slack, estado KNJ, hosts webhook),
paso **IA** (proveedores, claves, límites, precios, moneda, rate), paso
**OBS** y paso **Actualización y diagnóstico** (chequeo automático,
demo, mDNS, carpetas de sesiones). Guardar/probar/borrar aplica sin
reiniciar. Los secretos viven solo en el agente
(`data/connections.json`, 0600) y nunca vuelven al panel.

Las variables de entorno de abajo quedan como **respaldo/override**:
si están cargadas mandan sobre el panel y la tarjeta lo avisa
(«viene del entorno»). Solo quedan solo-por-entorno el arranque
(`PORT`, `HOST`, `DATA_DIR`, `DECK_PUBLIC`, `DECK_PUBLIC_URL`,
`DECK_ADMIN_TOKEN`) y las acciones personalizadas tipo app de
`data/config.json` (allowlist de comandos: por seguridad no se crean
desde el panel).

### Variables de entorno (resumen, respaldo/override)

| Variable | Default | Qué hace |
|---|---|---|
| `PORT` | `8766` (o `config.json`) | Puerto HTTP; pisa `config.port` |
| `HOST` | `0.0.0.0` (o `config.json`) | Interfaz de escucha; pisa `config.host` |
| `DATA_DIR` | `./data` | Carpeta de `config.json`/`state.json` |
| `DECK_PUBLIC` | `0` | `1` = modo público detrás de proxy (sin admin por loopback) |
| `DECK_ADMIN_TOKEN` | — | Token admin fijado por entorno (mín. 16 caracteres) |
| `DECK_PUBLIC_URL` | — | URL pública para logs/editor |
| `DECK_AI_API_KEY` / `DECK_AI_MODEL` / `DECK_AI_BASE_URL` | — | Proveedor de IA principal (ver «IA») |
| `DECK_AI_PROVIDERS_JSON` | — | Proveedores de IA extra (ver «IA») |
| `DECK_HA_URL` / `DECK_HA_TOKEN` | — | Home Assistant (ver «Automatización y casa») |
| `DECK_MQTT_URL` / `DECK_MQTT_TOPICS` | — | Broker MQTT (ver «Automatización y casa») |
| `DECK_WEBHOOK_HOSTS` | — | Hosts permitidos para webhooks salientes de reglas |


## IA (v0.7.0)

Chat, cuotas, sesiones y aprobaciones con cualquier proveedor
**OpenAI-compatible** (OpenAI, OpenRouter, DeepSeek, un LLM local tipo
Ollama/LM Studio, etc.). La **clave vive solo en el agente**: nunca viaja
al panel, nunca va en GitHub y no se loguea. El agente hace de proxy solo
hacia los hosts que vos configuraste.

**Para activarla** cargala en el editor → paso **IA** (proveedores,
clave, modelo, límites y precios; guardar/probar sin reiniciar).
Opcionalmente, las variables de entorno equivalentes quedan como
override:

| Variable | Para qué |
|---|---|
| `DECK_AI_API_KEY` | Clave del proveedor principal |
| `DECK_AI_MODEL` | Modelo, ej. `gpt-4o-mini` o el de tu proveedor |
| `DECK_AI_BASE_URL` | URL base OpenAI-compatible (default `https://api.openai.com/v1`) |
| `DECK_AI_NAME` | Nombre visible (opcional) |
| `DECK_AI_MONTHLY_TOKEN_LIMIT` / `DECK_AI_MONTHLY_REQUEST_LIMIT` | Límites mensuales con aviso al 80/100% (opcional) |
| `DECK_AI_PRICE_INPUT_PER_1M` / `DECK_AI_PRICE_OUTPUT_PER_1M` | Precios por 1M tokens para costo estimado (opcional; sin precios no se inventa costo) |
| `DECK_AI_PROVIDERS_JSON` | Proveedores extra: `[{"id":"openrouter","name":"OpenRouter","baseUrl":"https://openrouter.ai/api/v1","model":"...","apiKeyEnv":"OPENROUTER_API_KEY"}]` (la clave va en la variable nombrada) |
| `DECK_AI_RATE_PER_MIN` | Máximo de pedidos de chat por minuto (default 20) |

La config legada en `data/config.json` (`"ai": { "providers": [...] }`)
sigue leyéndose como respaldo debajo del panel y del entorno.

Sin clave, los widgets de IA muestran el estado honesto «Sin clave
configurada en el agente» y el resto del panel funciona igual.

- **Chat con IA**: mensaje → respuesta desde el teléfono, modelo visible,
  historial corto por sesión. Sesiones guardadas en el agente
  (`data/ai-state.json`): continuar, renombrar y borrar desde el widget
  «Sesiones de IA».
- **Cuota y uso**: contador local por proveedor/modelo con los tokens que
  reporta la API, pedidos, historial diario persistido y aviso al 80/100%
  del límite mensual que configures (en el widget o en el proveedor). Al
  100% el chat se bloquea hasta subir el límite o el mes siguiente.
- **Estado de proveedores**: ping a `/models` con latencia, semáforo y
  último error con código (sin clave).
- **Aprobaciones**: si la IA propone una acción sensible (abrir una URL,
  ejecutar una acción de tu allowlist o enviar un webhook), queda
  **pendiente** y solo se ejecuta si la aprobás desde el widget
  «Aprobaciones de IA». Nunca se ejecuta sola.
- **KNJ**: el widget «IA de KNJ BOT CLOUD» muestra la salud general de
  `bots.knjpro.site/health`; el semáforo interno de IA de KNJ no es
  público y se ve en el panel de KNJ BOT CLOUD.

## Automatización y casa (v0.8.0)

Reglas en el agente, MQTT propio y Home Assistant. **Todas las claves
viven solo en el agente**: nunca viajan al panel, nunca van en GitHub y
no se loguean. Sin configurar, los widgets muestran el estado honesto
y el resto del panel funciona igual.

**Para activarlo** cargalo en el editor → paso **Conexiones**
(Home Assistant, MQTT, Slack, KNJ, webhooks; guardar/probar/borrar sin
reiniciar). Las variables equivalentes quedan como override:

| Variable | Para qué |
|---|---|
| `DECK_HA_URL` | URL de tu Home Assistant, ej. `http://192.168.1.10:8123` |
| `DECK_HA_TOKEN` | Token de larga duración de HA (Perfil → Seguridad → Tokens de larga duración) |
| `DECK_MQTT_URL` | Broker MQTT: `mqtt://host:1883` o `mqtts://host:8883` |
| `DECK_MQTT_USERNAME` / `DECK_MQTT_PASSWORD` | Credenciales del broker (opcionales) |
| `DECK_MQTT_TOPICS` | Topics a suscribir, separados por coma. Ej. `casa/temp,casa/luz/estado` |
| `DECK_MQTT_CLIENT_ID` | Client ID (opcional) |
| `DECK_WEBHOOK_HOSTS` | Hosts permitidos para webhooks salientes de reglas, separados por coma. Ej. `n8n.tudominio.com,hooks.ejemplo.com:8443` |

En el editor, la sección **«Automatización y casa»** (solo admin) muestra
el estado de MQTT/HA/hosts, lista las reglas, permite crear/pausar/borrar/
probar y ver el historial. También está **«Descubrir entidades HA»** para
elegir entidades en los widgets sin tipear IDs a ciegas.

- **Reglas** (persistidas en `data/automation.json`, sin SQL manual):
  disparadores por **horario** (cron simple de 5 campos, ej. `0 9 * * 1-5`),
  **webhook entrante** con secreto propio por regla (header `x-deck-secret`,
  comparación en tiempo constante), **umbral de stat** de PC o de este
  dispositivo (el teléfono reporta batería/almacenamiento cada 30 s),
  **cuota IA** al 80/100% y **sitio caído**. Acciones: acción de la
  allowlist, webhook saliente **solo a hosts permitidos** con reintento
  acotado, notificación al panel por SSE (toast + vibración + widget
  Notificaciones), cambiar la página del panel, publicar MQTT, llamar a
  Home Assistant o registrar evento. Con cooldown entre disparos e
  historial de ejecuciones. Las reglas sensibles pueden pedir
  **«requiere aprobación»**: quedan pendientes en el widget
  «Aprobaciones de IA» y no se ejecutan hasta que apruebes.
- **MQTT 3.1.1 propio** (sin dependencias): conectar/suscribir/publicar
  QoS 0/1 con PUBACK, retained, comodines `+`/`#`, TLS con `mqtts://`,
  reconexión con backoff y últimos valores por topic. Widgets de estado,
  valor y publicar. El widget de valor suscribe su topic al vuelo.
- **Home Assistant vía REST**: descubrimiento de entidades, estado,
  interruptor, luz con brillo (25/50/75/100%), escena/script y clima/
  termostato (actual y objetivo). Servicios permitidos por allowlist de
  dominios (switch, light, scene, script, climate, fan, cover, lock,
  input_boolean): nada fuera de eso se puede llamar desde el panel.
- Plantillas **Casa** y **Automatización** listas para aplicar.

> En Coolify, Home Assistant/MQTT tienen que ser alcanzables desde el
> servidor (URL pública, Tailscale o el broker en el mismo servidor).
> Si tu HA está solo en tu LAN, la vía es el agente local en tu PC.

## Distribución y escala (v0.9.0) + cierre de huecos (v0.10.0)

- **13 idiomas de UI principal completos** (es/pt/en/de/fr/it/nl/pl/ru/
  ja/zh/ar/hi, árabe RTL): selector, detección del navegador y
  persistencia por dispositivo (`deck-lang`). es/pt/en además cubren
  widgets y plantillas; en el resto, los textos internos de widget caen
  a español (parcial declarado). Arquitectura lista para 25: un archivo
  `public/js/i18n-<lang>.js` por idioma.
- **Grilla fina**: columnas/filas por página y orientación (4×6, 6×8,
  12×6 o a mano) con spans libres por widget; los layouts viejos no se
  tocan. Drag and drop y preview fiel vertical/horizontal.
- **OBS, audio, sesiones IA locales y estado KNJ**: ver widgets arriba.
  Variables: `DECK_OBS_URL`, `DECK_OBS_PASSWORD`, `DECK_KNJ_STATUS_URL`,
  `DECK_KNJ_STATUS_TOKEN`, `DECK_CLAUDE_DIR`, `DECK_CODEX_DIR`.
- **Fallback USB/Wi-Fi en Android**: la app prueba la URL de red y la de
  cable (`127.0.0.1` vía adb reverse) y usa la que responda.
- **Instaladores por SO**: `scripts/package.sh` genera zip Windows,
  tar.gz Linux (+ `.desktop`) y zip macOS; workflow de Actions listo
  (`.github/workflows/release-packages.yml`, se sube por la web).
  Guía sin terminal en [docs/INSTALACION.md](docs/INSTALACION.md).
  Bandeja/menú: parcial honesto, sin app nativa por SO todavía.
- **Layout por teléfono**: cada dispositivo emparejado puede tener sus
  propias páginas/apariencia o usar el layout compartido. En el editor se
  elige qué layout se edita (Compartido o un teléfono), con botón para
  volver al compartido; el panel recibe su layout por SSE sin refresh.
- **Multi-PC en Android**: la app guarda varios agentes (nombre + URL),
  cambia entre ellos y migra el agente único anterior.
- **Apariencia**: presets globales, por página y por widget (acento,
  esquinas, densidad, tamaño de fuente y superficie) con vista previa en
  vivo en el editor.
- **Smart Stack**: varios widgets en un slot, con rotación automática,
  tap/swipe e indicadores; se arma desde los ajustes del widget.
- **Gráficos históricos**: el agente guarda la última hora de CPU, RAM,
  red y batería de la PC; sparklines en los widgets de stats y widget
  «Gráfico histórico». La batería del teléfono guarda su historial local.
- **Widgets nuevos sin claves**: radio por internet (stream configurable),
  ahora suena vía Media Session donde el navegador lo expone (si no, lo
  dice), ping a host externo, GitHub CI/reviews de repos públicos,
  horarios de oración (Aladhan, ubicación configurable) y centro de
  notificaciones persistente con leído/no leído.
- **Control de procesos y combinaciones de teclas**: solo en el agente
  local, con confirmación y allowlist del dueño en `data/config.json`
  (`processControl.allowNames`, `keyCombos`); comandos fijos por SO, sin
  shell. En modo público el widget dice «solo agente local».
- **Actualizaciones**: el agente chequea GitHub Releases al arrancar y
  cada 6 h (`DECK_UPDATE_INTERVAL_HOURS`; `DECK_UPDATE_CHECK=0` lo apaga).
  Panel y editor avisan con banner y, solo para el admin del agente
  local, botón «Actualizar ahora»: descarga el instalador/paquete de la
  release, verifica SHA-256 si la release trae `SHA256SUMS.txt` (si no,
  tamaño + HTTPS) e instala reiniciando el agente. Solo URLs de
  `github.com/jm181987/deck_knj/releases`; en servidor/Coolify la
  actualización es por deploy. La app Android avisa si hay APK nueva y
  abre su descarga. La APK firmada queda documentada en `android/README.md`
  (keystore del dueño como secretos de Actions; ninguna clave en el repo).

## Acciones: la allowlist (importante)

El panel **nunca** puede ejecutar comandos arbitrarios. Solo puede disparar
las acciones que vos, el dueño, definís en `data/config.json`:

```json
"actions": [
  { "id": "abrir-knj", "label": "Abrir tuweb.knjpro.site", "type": "url",
    "url": "https://tuweb.knjpro.site" },
  { "id": "bloc", "label": "Bloc de notas", "type": "app",
    "command": "notepad.exe", "args": [] }
]
```

- `type: "url"` abre la URL en el navegador de la PC (solo http/https).
- `type: "app"` lanza `command` + `args` **sin shell** (execFile/spawn).
- Después, en el editor agregás un widget «Botón de acción» y elegís la acción.

Media/volumen usa comandos fijos por SO: `playerctl` y
`pactl`→`wpctl`→`amixer` en Linux,
AppleScript en macOS, teclas multimedia vía PowerShell en Windows.
Best-effort: si el comando no existe, el panel muestra el error.

## Webhooks

Un widget «Valor webhook» muestra el último valor recibido:

```bash
curl -X POST http://192.168.1.50:8766/api/webhook/ventas-hoy \
  -H "Content-Type: application/json" \
  -H "x-deck-secret: tu-secreto" \
  -d '{"value": 12}'
```

El secreto se define en `data/config.json` → `webhookSecrets`. Si un nombre
no tiene secreto configurado, el POST exige token de dispositivo/admin.

## Seguridad

- **Pairing** con código de 6 dígitos de un solo uso; 5 intentos fallidos
  bloquean el pairing 5 minutos.
- Cada teléfono tiene un **token persistente**; en disco solo se guarda su
  hash SHA-256. Se puede revocar desde el editor.
- **Editor y config**: solo localhost o token admin. El teléfono emparejado
  solo lee config/stats y dispara acciones de la allowlist + media.
- **Lectura de la PC (v0.24.0)**: solo agente local, solo lectura, nivel
  por teléfono activado por el dueño y auditoría de cada lectura/descarga.
  En público/demo está bloqueada siempre. Dar lectura total a un teléfono
  es dar acceso a tus archivos: activalo solo en tus dispositivos.
- En **modo local** está pensado para LAN o Tailscale (habla HTTP plano).
  Para internet usá el **modo público** (`DECK_PUBLIC=1`) detrás de un
  proxy HTTPS como el de Coolify: ahí loopback no da admin y todo exige
  token (ver «Deploy en Coolify»). Nunca lo expongas a internet en modo
  local: detrás de un proxy, «localhost» sería todo el mundo.

## Arquitectura

```
deck_knj/
  src/
    agent.js     Servidor HTTP: panel + editor + API (sin dependencias)
    runtime.js   Variables de entorno (PORT/DATA_DIR/DECK_PUBLIC/…)
    config.js    Config del dueño, plantillas, validación, allowlist
    auth.js      Pairing, tokens (hash), dispositivos, webhooks
    stats.js     CPU/RAM/disco/red/procesos/temperatura por SO, best-effort
    qr.js        QR de pairing propio (SVG + consola), sin dependencias
    connection.js Wi-Fi/Tailscale/adb: detección y comandos fijos
    mdns.js      Descubrimiento mDNS/Bonjour propio
    actions.js   Ejecución allowlist + media/volumen por SO
    widgets.js   Registro de widgets (fuente de verdad)
    ai.js        IA: proveedores, cuotas, sesiones, aprobaciones
    automation.js Reglas: cron/webhook/umbral/cuota/sitio → acciones
    mqtt.js      Cliente MQTT 3.1.1 propio (QoS 0/1, TLS, reconexión)
    homeassistant.js Home Assistant REST con allowlist de servicios
    history.js   Histórico de stats (última hora) para sparklines
    update.js    Aviso de release nueva de GitHub (sin auto-instalar)
    control.js   Procesos/teclas solo local, allowlist y comandos fijos
    ping.js      Ping externo DNS+TCP con bloqueo de rangos privados
    pc-access.js Lectura total local: explorador, búsqueda, sistema, permisos y auditoría
  public/
    index.html   Panel táctil (PWA)
    editor.html  Editor visual
    js/panel.js  Swipe, dots, wake lock, refresco en vivo
    js/editor.js CRUD de páginas/widgets + vista previa
    js/widgets.js Render de cada widget
    js/pc-access.js Explorador de la PC + permisos/auditoría del editor
    js/i18n.js   Idiomas es/pt/en del panel/editor + apariencia/update
    js/i18n-widgets.js Traducciones de widgets/plantillas/categorías
    manifest.webmanifest / sw.js / icons/
  android/       App nativa: conexión + QR + reconexión (APK en Actions)
  scripts/       Arranque automático por SO
  start-deck.*   Arranque con doble clic por SO
  test/          node:test — config, auth, allowlist, stats, servidor
  data/          (se crea al correr, fuera de git) config.json + state.json
  Dockerfile     Imagen para Coolify/Docker (puerto 8766, volumen /app/data)
```

## Crear un widget nuevo

1. Definilo en `src/widgets.js`: `id`, `name`, `category`, `description`,
   `icon`, `defaultSpan` y `props` editables (con `default` si aplica).
   El editor y la validación se arman solos desde ahí.
2. Sumá su render en `public/js/widgets.js` con el mismo `id`:
   `mount(el, ctx)` dibuja y puede devolver `update(ctx)` para el refresco
   en vivo. `ctx` trae `props`, `stats`, `webhooks`, `api()` y `toast()`.
3. Si necesita datos nuevos, exponelos en `src/stats.js` o en una ruta
   nueva de `src/agent.js`.
4. Corré `npm test`: hay un test que exige que todo widget registrado
   tenga render y viceversa.

## Tests

```bash
npm test
```

## Roadmap

La meta es la paridad funcional completa con PhoneBox; el checklist con
estado (hecho/parcial/falta) y fases ordenadas vive en
[docs/PARIDAD.md](docs/PARIDAD.md). Resumen:

- Lo que queda es del dueño/hardware: APK firmada con su keystore, app
  iOS nativa, bandeja/menú nativa por SO, los 12 idiomas restantes
  (meta 25) y textos de widget en los 10 idiomas nuevos.
- Verificación en hardware real: APK/QR/fallback en teléfono, agente y
  audio en Windows/macOS, OBS/MQTT/Home Assistant contra los del dueño.
  (IA: v0.7.0. Automatización/MQTT/HA: v0.8.0. Distribución: v0.9.0.
  Cierre de huecos: v0.10.0 — grilla fina, OBS, audio, fallback
  USB/Wi-Fi, sesiones IA locales, estado KNJ, 13 idiomas e instaladores;
  170 widgets/40 plantillas en v0.17.0.)

## Licencia

MIT — Jorge Marquez / KNJ. Ver `LICENSE`.
