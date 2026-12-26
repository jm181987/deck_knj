# Deck KNJ — app Android nativa

App nativa (WebView) del panel Deck KNJ: pantalla completa, pantalla
siempre encendida, pantalla de conexión con **escaneo de QR** de pairing,
reconexión automática con espera creciente, URL del agente guardada y
teclas de volumen para cambiar de página. El token de pairing lo guarda
el propio panel en el almacenamiento del WebView.

## Descargar el APK

El APK debug se compila en **GitHub Actions** en cada push que toca
`android/` (workflow «Android APK»): entrá a la pestaña **Actions** del
repo, abrí la última corrida verde y descargá el artefacto
**`deck-knj-debug-apk`**. Instalalo en el teléfono (Android va a pedir
permitir instalar desde esa fuente: es un APK debug sin firmar para
tienda; la APK firmada de release es fase posterior).

Estado honesto: el entorno de desarrollo no tiene Android SDK, así que el
APK se compila en Actions, no localmente. Si la corrida falla, el log de
Actions dice por qué.

## Usar

1. Arrancá el agente en tu PC (o usá tu servidor Coolify).
2. En la app tocá **Escanear QR** y apuntá al QR de la consola del
   agente o del editor («Acceso y teléfono»). También podés pegar la URL
   y el código a mano.
3. Queda conectado y guardado. Botón ⚙ (arriba a la derecha) para cambiar
   de agente; volumen +/− cambia de página.

Conexiones soportadas: Wi-Fi LAN, Tailscale (IP `100.x`), USB con
`adb reverse` (URL `http://127.0.0.1:8766` en el teléfono) y HTTPS
público (ej. `https://deck.knjpro.site`).

## Compilar a mano (con SDK)

```bash
cd android
gradle assembleDebug
# APK en app/build/outputs/apk/debug/app-debug.apk
```

Requiere JDK 17 y Android SDK (compileSdk 34). Dependencia única:
ZXing embebido (`com.journeyapps:zxing-android-embedded`) para el QR.
`usesCleartextTraffic=true` porque el agente local habla HTTP en la LAN.
