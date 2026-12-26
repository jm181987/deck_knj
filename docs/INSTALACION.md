# Instalar Deck KNJ sin terminal

Deck KNJ tiene dos piezas: el **agente** (en tu PC o en tu servidor
Coolify) y el **panel** (en el teléfono: PWA instalable o app Android).

## Agente en tu PC (stats y controles reales de esa PC)

Requisito único: **Node.js 18 o más nuevo** (gratis en
<https://nodejs.org>, instalador con siguiente-siguiente).

1. Descargá el paquete de tu sistema desde GitHub Actions
   (*Paquetes del agente* → artefacto `deck-knj-agent-packages`) o el
   repo: `deck-knj-<versión>-windows.zip`, `-linux.tar.gz` o
   `-macos.zip`.
2. Descomprimilo donde quieras (ej. Escritorio o Documentos).
3. Doble clic para arrancar, sin terminal:
   - **Windows:** `start-deck.bat`
   - **macOS:** `start-deck.command` (la primera vez: clic derecho →
     Abrir, por Gatekeeper)
   - **Linux:** `start-deck.sh` (o el acceso `deck-knj.desktop`)
4. Se abre una ventana con las URLs y un **QR**: escanealo con el
   teléfono (cámara o app Deck KNJ) y queda emparejado.
5. El editor queda en la URL que muestra la ventana (`/editor`).

### Que arranque solo al encender la PC

- **Windows:** clic derecho en `autostart-windows.ps1` → Ejecutar con
  PowerShell (crea el acceso en la carpeta Inicio).
- **macOS:** doble clic en `autostart-macos.sh` (LaunchAgent).
- **Linux:** `./autostart-linux.sh` (systemd de usuario).

### Bandeja del sistema / barra de menú

Todavía no hay icono de bandeja: el agente corre en su ventana y se
administra desde el editor en el navegador. Es un parcial honesto
(ver `docs/PARIDAD.md`): hacerlo bien sin dependencias pesadas pide
una app nativa por SO (Electron/Tauri o nativo), que queda como vía
futura. Mientras tanto, la ventana del agente muestra URLs, QR y
código de pairing, y el editor cubre todos los ajustes.

## Panel en el teléfono

- **PWA:** abrí la URL del agente en Chrome Android → menú →
  «Instalar app». Pantalla completa, sin tienda.
- **App Android:** APK desde GitHub Actions (*Android APK* →
  artefacto `deck-knj-debug-apk`, o `deck-knj-release-apk` si están
  cargados los secretos de firma del dueño). Al abrirla: URL + código
  o escaneo del QR. Guarda varios agentes (multi-PC) y hace fallback
  automático USB/Wi-Fi: prueba la URL de red y la de cable
  (`127.0.0.1` vía `adb reverse`) y usa la que responda.
- **iPhone/iPad:** la PWA abre en Safari; no hay app iOS nativa.

## Servidor propio (Coolify)

Deploy con el `Dockerfile` del repo, puerto 8766, volumen `/app/data`,
`DECK_PUBLIC=1` y dominio propio (ej. `deck.knjpro.site`). En ese modo
los datos de sistema son del teléfono que usa la app; lo del servidor
queda etiquetado «Servidor» y es opcional. Detalle en el README.
