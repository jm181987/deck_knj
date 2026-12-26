# Deck KNJ — app Android nativa (wrapper)

Wrapper WebView mínimo: pantalla completa, pantalla siempre encendida y URL
del agente configurable (se pide al primer arranque; long-press para cambiarla).

**Estado honesto:** este proyecto fuente **todavía no fue compilado** (el
entorno de desarrollo no tenía Android SDK), así que **no hay APK lista**.
La vía verificada de la v1 es la **PWA instalable**: abrí la URL del agente
en Chrome del teléfono → menú → «Instalar app». Queda a pantalla completa,
con icono propio y wake lock, sin APK.

Para compilar el wrapper cuando haya SDK:

```bash
cd android
gradle wrapper   # si falta el wrapper
./gradlew assembleDebug
# APK en app/build/outputs/apk/debug/
```

`usesCleartextTraffic=true` porque el agente habla HTTP en la red local.
Si algún día el agente tiene HTTPS, eso se puede apagar.
