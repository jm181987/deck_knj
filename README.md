# Deck KNJ

Panel táctil propio de KNJ: convertí un teléfono Android viejo en una
pantalla de control para tu PC — stats en vivo, botones de acción, media,
notas, pomodoro y más — con un agente liviano en la computadora y un editor
visual en el navegador.

**Sin nube, sin cuentas, sin dependencias.** El agente es Node.js puro
(>= 18) usando solo la librería estándar. Todo queda en tu red local.

> Hecho desde cero por Jorge Marquez / KNJ, inspirado en el concepto de
> «teléfono viejo como panel de escritorio». No usa código ni marca de
> ningún otro proyecto. Licencia MIT.

## Qué trae la v1

- **Agente** (Windows / Linux / macOS): sirve el panel, el editor y la API.
  Stats reales: CPU, RAM, disco, red, uptime, procesos.
- **Panel táctil (PWA instalable en Android)**: pantalla completa, pantalla
  siempre encendida (wake lock), páginas con swipe y puntos, grilla
  responsive vertical/horizontal, tema oscuro KNJ, datos en vivo cada 2 s.
- **Editor visual**: páginas CRUD, agregar/quitar/reordenar widgets, tamaño
  (1x1, 2x1, 1x2, 2x2), plantillas (Inicio, Sistema, Control,
  Productividad), vista previa en vivo, pairing y dispositivos.
- **15 widgets**: reloj/fecha, CPU, RAM, disco, red, sistema, procesos,
  notas, checklist, pomodoro, atajo web, botón de acción, media/volumen,
  valor webhook y texto libre.
- **Seguridad**: pairing con código de un solo uso + token por teléfono;
  acciones solo desde una allowlist que define el dueño en un archivo;
  editor completo solo desde localhost o con token admin.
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
- Aplicás plantillas: Inicio, Sistema, Control, Productividad.
- Ves la **vista previa en vivo** con datos reales.
- Ves el código de pairing y revocás teléfonos emparejados.
- **Guardar en el agente** persiste en `data/config.json`; en el teléfono
  tocá ⟳ para tomar los cambios.

Desde otro equipo, el editor pide el **token admin** (el que se mostró una
sola vez al primer arranque).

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
- Pensado para **LAN o Tailscale**. No lo expongas a internet tal cual:
  habla HTTP plano. Para acceso remoto, usá Tailscale (la IP `100.x` del
  agente funciona igual que la local) o un túnel con HTTPS delante.

## Arquitectura

```
deck_knj/
  src/
    agent.js     Servidor HTTP: panel + editor + API (sin dependencias)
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

- Conexión USB/adb (sin Wi-Fi) y despertar el panel al enchufar.
- APK firmada del wrapper Android + releases.
- Más widgets: clima sin clave (configurable), calendario, GitHub/CI,
  cuotas de IA, y widgets propios de KNJ (estado de bots, CRM, prospección).
- HTTPS opcional / pairing con QR.
- Varios agentes: un teléfono, varias PCs.

## Licencia

MIT — Jorge Marquez / KNJ. Ver `LICENSE`.
