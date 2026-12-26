# Deck KNJ — app Android nativa

App nativa (WebView) del panel Deck KNJ: pantalla completa, pantalla
siempre encendida, pantalla de conexión con **escaneo de QR** de pairing,
reconexión automática con espera creciente, **varias PCs/agentes**
guardados y teclas de volumen para cambiar de página. El token de
pairing lo guarda el propio panel en el almacenamiento del WebView.

Versión actual: **0.9.0** (`versionCode 9`, `versionName "0.9.0"` en
`app/build.gradle`).

## Descargar el APK

El APK se compila en **GitHub Actions** en cada push que toca
`android/` (workflow «Android APK»): entrá a la pestaña **Actions** del
repo, abrí la última corrida verde y descargá el artefacto:

- **`deck-knj-release-apk`** — release **firmada**, si cargaste los
  secretos de firma (ver abajo). Es la que conviene instalar y
  actualizar: Android solo deja actualizar una app si la firma coincide.
- **`deck-knj-debug-apk`** — debug sin firmar para tienda, si todavía
  no hay secretos. Sirve para probar; al pasar a la firmada hay que
  desinstalar la debug primero (firma distinta).

Estado honesto: el entorno de desarrollo no tiene Android SDK, así que
el APK se compila en Actions, no localmente. Si la corrida falla, el log
de Actions dice por qué.

> Nota de publicación: el workflow vive en `.github/workflows/android.yml`
> y solo puede subirlo quien tenga permiso de workflows en el repo
> (la subida automática de archivos no puede tocar workflows).

## Usar (multi-PC)

1. Arrancá el agente en tu PC (o usá tu servidor Coolify).
2. En la app tocá **Escanear QR** y apuntá al QR de la consola del
   agente o del editor («Acceso y teléfono»). También podés pegar la URL
   y el código a mano, con un **nombre** para esa PC (ej. «Oficina»).
3. Queda conectado y guardado. Botón ⚙ (arriba a la derecha) para
   cambiar de agente; volumen +/− cambia de página.

**Varias PCs:** en la pantalla de conexión (⚙) aparece la lista
«Mis PCs / agentes»: el activo lleva **●**, tocando otro cambiás al
instante, **✕** lo quita de la lista, y conectar por formulario o QR
agrega (o actualiza) ese agente y lo deja activo. La URL única de
versiones anteriores se migra sola a la lista al abrir la 0.9.0.

Conexiones soportadas: Wi-Fi LAN, Tailscale (IP `100.x`), USB con
`adb reverse` (URL `http://127.0.0.1:8766` en el teléfono) y HTTPS
público (ej. `https://deck.knjpro.site`).

## APK firmada de release (una sola vez)

La firma es tuya y **nunca va al repo**: el keystore entra a GitHub
Actions como secreto en base64 y solo existe dentro del runner.

### 1. Generar el keystore (en tu PC, con JDK 17)

```bash
keytool -genkeypair -v \
  -keystore deck-knj-release.keystore \
  -alias deck-knj \
  -keyalg RSA -keysize 2048 -validity 10000
```

Te pide una contraseña del keystore y otra de la clave (pueden ser la
misma). Guardá el archivo y las contraseñas en un lugar seguro: **si lo
perdés, no podés actualizar la app instalada** con la misma firma.

### 2. Pasar el keystore a base64

```bash
# Linux / macOS
base64 -w0 deck-knj-release.keystore > keystore.b64
# Windows PowerShell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("deck-knj-release.keystore")) | Set-Content keystore.b64
```

### 3. Cargar los 4 secretos en GitHub

Repo → **Settings → Secrets and variables → Actions → New repository
secret**, uno por uno:

| Secreto | Valor |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | contenido completo de `keystore.b64` |
| `ANDROID_KEYSTORE_PASSWORD` | contraseña del keystore |
| `ANDROID_KEY_ALIAS` | `deck-knj` (el alias del paso 1) |
| `ANDROID_KEY_PASSWORD` | contraseña de la clave |

### 4. Compilar

Actions → «Android APK» → **Run workflow** (o un push que toque
`android/`). Con los secretos presentes, el workflow decodifica el
keystore en el runner, corre `gradle assembleRelease` y sube el
artefacto **`deck-knj-release-apk`** firmado. Sin secretos, sigue
compilando el debug como antes. Borrá `keystore.b64` de tu PC al
terminar (el `.keystore` guardalo offline, no lo commitees jamás).

## Compilar a mano (con SDK)

```bash
cd android
gradle assembleDebug
# APK en app/build/outputs/apk/debug/app-debug.apk
```

Release firmada local (mismas variables que usa el workflow):

```bash
export DECK_KEYSTORE_PATH=/ruta/deck-knj-release.keystore
export DECK_KEYSTORE_PASSWORD=...
export DECK_KEY_ALIAS=deck-knj
export DECK_KEY_PASSWORD=...
gradle assembleRelease
# APK en app/build/outputs/apk/release/app-release.apk
```

Sin `DECK_KEYSTORE_PATH`, `assembleRelease` sale sin firmar.

Requiere JDK 17 y Android SDK (compileSdk 34). Dependencia única:
ZXing embebido (`com.journeyapps:zxing-android-embedded`) para el QR.
`usesCleartextTraffic=true` porque el agente local habla HTTP en la LAN.
