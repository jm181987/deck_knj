# Deck KNJ

Panel táctil propio de KNJ: convertí un teléfono Android viejo en una
pantalla de control para tu PC — stats en vivo, botones de acción, media,
notas, pomodoro y más — con un agente liviano en la computadora y un editor
visual en el navegador.

**Sin cuentas y sin dependencias.** El agente es Node.js puro (>= 18)
usando solo la librería estándar. Corre en tu red local o desplegado en
tu propio servidor con Coolify (ver «Deploy en Coolify»).

> Hecho desde cero por Jorge Marquez / KNJ, inspirado en el concepto de
> «teléfono viejo como panel de escritorio». No usa código ni marca de
> ningún otro proyecto. Licencia MIT.
>
> **Meta:** llegar a hacer todo lo que hace
> [PhoneBox](https://github.com/ersinkoc/phonebox). El checklist completo
> de capacidades, estado y fases está en [docs/PARIDAD.md](docs/PARIDAD.md).

## Qué trae

- **Agente** (Windows / Linux / macOS): sirve el panel, el editor y la API.
- **Panel táctil (PWA instalable en Android)**: pantalla completa, pantalla
  siempre encendida (wake lock), páginas con swipe y puntos, grilla
  responsive vertical/horizontal, tema oscuro KNJ, datos en vivo cada 2 s.
- **Editor visual**: páginas CRUD, agregar/quitar/reordenar widgets, tamaño
  (1x1, 2x1, 1x2, 2x2), plantillas (Inicio, Este dispositivo, Servidor,
  Control, Productividad), vista previa en vivo en un teléfono realista
  (vertical/horizontal, se escala al alto de la ventana), pairing y
  dispositivos.
- **Datos de sistema = este dispositivo**: batería, conexión, memoria y
  núcleos, almacenamiento de la app, pantalla y plataforma salen de las
  APIs del navegador del teléfono que usa la app, **no del servidor**.
  Lo que el navegador no expone (uso de CPU en vivo, RAM usada, procesos
  del teléfono) no se inventa: el widget lo dice. Los widgets del agente
  quedan como opción separada y etiquetada «Servidor» (en Coolify) o
  «Esta PC» (agente local): CPU, RAM, disco, red, sistema y procesos.
- **21 widgets**: reloj/fecha, batería, conexión, memoria y núcleos,
  almacenamiento, pantalla, sistema del dispositivo, CPU/RAM/disco/red/
  sistema/procesos (servidor/PC), notas, checklist, pomodoro, atajo web,
  botón de acción, media/volumen, valor webhook y texto libre.
- **Seguridad**: pairing con código de un solo uso + token por teléfono;
  acciones solo desde una allowlist que define el dueño en un archivo;
  editor completo solo desde localhost o con token admin. En modo público
  (`DECK_PUBLIC=1`, Coolify) localhost ya no da admin: todo exige token.
- **Wrapper Android nativo** en `android/` (fuente, todavía sin compilar:
  la vía verificada de la v1 es la PWA instalable — ver `android/README.md`).

## Cómo correr el agente

Requisito: [Node.js](https://nodejs.org) 18 o más nuevo.

```bash
git clone https://github.com/jm181987/deck_knj.git
cd deck_knj
npm start
```

En **Windows** es lo mismo desde PowerShell o CMD (instalá Node LTS desde
nodejs.org). Al arrancar, la consola muestra:

```
Deck KNJ — agente en marcha
  Panel/editor: http://127.0.0.1:8766   (editor: http://127.0.0.1:8766/editor)
  Panel/editor: http://192.168.1.50:8766   (editor: http://192.168.1.50:8766/editor)
  Código de pairing (un solo uso): 123456
  Token admin (guardalo, se muestra una sola vez): …
```

La primera vez se crea `data/config.json` (tu configuración) y
`data/state.json` (dispositivos y hashes de tokens). Esa carpeta no va a git.

> Windows puede pedir permiso de firewall la primera vez: permití el acceso
> en **redes privadas** para que el teléfono pueda conectar.

## Conectar el teléfono (Wi-Fi)

1. Teléfono y PC en la **misma red Wi-Fi**.
2. En el navegador del teléfono abrí la URL de red local que mostró el
   agente, ej. `http://192.168.1.50:8766`.
3. Ingresá el **código de pairing** de 6 dígitos y un nombre para el teléfono.
4. Menú del navegador (Chrome) → **«Instalar app»** / «Agregar a pantalla
   de inicio». Queda como app a pantalla completa con icono propio.
5. Dejá el teléfono enchufado junto al teclado: el panel mantiene la
   pantalla encendida mientras está abierto.

Para emparejar otro teléfono: en el editor (`/editor` desde la PC) hay un
código nuevo, o reiniciá el agente. Cada código sirve **una sola vez**.

## Editor

Abrí `http://127.0.0.1:8766/editor` en la PC. Desde ahí:

- Creás/borrás/renombrás páginas y agregás widgets con su tamaño y props.
- Aplicás plantillas: Inicio, Este dispositivo, Servidor, Control, Productividad.
- La vista previa es un teléfono realista: alterná **Vertical/Horizontal**;
  se escala sola al alto de la ventana y la grilla responde como en el
  teléfono real (2 columnas vertical, 4 horizontal).
- Ves la **vista previa en vivo** con datos reales.
- Ves el código de pairing y revocás teléfonos emparejados.
- **Guardar en el agente** persiste en `data/config.json`; en el teléfono
  tocá ⟳ para tomar los cambios.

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

### Variables de entorno (resumen)

| Variable | Default | Qué hace |
|---|---|---|
| `PORT` | `8766` (o `config.json`) | Puerto HTTP; pisa `config.port` |
| `HOST` | `0.0.0.0` (o `config.json`) | Interfaz de escucha; pisa `config.host` |
| `DATA_DIR` | `./data` | Carpeta de `config.json`/`state.json` |
| `DECK_PUBLIC` | `0` | `1` = modo público detrás de proxy (sin admin por loopback) |
| `DECK_ADMIN_TOKEN` | — | Token admin fijado por entorno (mín. 16 caracteres) |
| `DECK_PUBLIC_URL` | — | URL pública para logs/editor |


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

Media/volumen usa comandos fijos por SO: `playerctl`/`pactl` en Linux,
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
    stats.js     CPU/RAM/disco/red/procesos por SO, best-effort
    actions.js   Ejecución allowlist + media/volumen por SO
    widgets.js   Registro de widgets (fuente de verdad)
  public/
    index.html   Panel táctil (PWA)
    editor.html  Editor visual
    js/panel.js  Swipe, dots, wake lock, refresco en vivo
    js/editor.js CRUD de páginas/widgets + vista previa
    js/widgets.js Render de cada widget
    manifest.webmanifest / sw.js / icons/
  android/       Wrapper nativo WebView (fuente, sin compilar aún)
  test/          node:test — config, auth, allowlist, stats, servidor
  data/          (se crea al correr, fuera de git) config.json + state.json
  Dockerfile     Imagen para Coolify/Docker (puerto 8766, volumen /app/data)
```

## Crear un widget nuevo

1. Definilo en `src/widgets.js`: `id`, `name`, `description` y `props`
   editables. El editor y la validación se arman solos desde ahí.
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

- Conexión USB/adb (sin Wi-Fi) y despertar el panel al enchufar.
- APK firmada del wrapper Android + releases.
- Más widgets: clima sin clave (configurable), calendario, GitHub/CI,
  cuotas de IA, y widgets propios de KNJ (estado de bots, CRM, prospección).
- Pairing con QR.
- Varios agentes: un teléfono, varias PCs.

## Licencia

MIT — Jorge Marquez / KNJ. Ver `LICENSE`.
