# Deck KNJ para iOS

App SwiftUI mínima (v0.20.0): panel del agente local a pantalla
completa en WKWebView, URL del agente configurable y guardada.

**Estado honesto:** el código está en el repo pero **no fue compilado**
en el entorno de desarrollo (no hay Xcode fuera de una Mac). Para
compilarlo:

1. En una Mac con Xcode 15+, abrir `DeckKNJ.xcodeproj`.
2. Elegir tu equipo de firma en *Signing & Capabilities*
   (bundle id `site.knjpro.deck`).
3. Compilar en tu iPhone o simulador (iOS 16+).
4. En la app, tocar el engranaje y poner la URL de tu agente
   (ej. `http://192.168.1.10:8766` o tu IP de Tailscale).
5. Emparejar con el código que muestra el editor, igual que Android.

Notas:

- `Info.plist` permite HTTP local (`NSAllowsLocalNetworking`) porque el
  agente de tu PC sirve por HTTP en la LAN; para HTTPS público no hace
  falta.
- Falta frente a Android: escaneo QR nativo, teclas de volumen para
  cambiar página y aviso de actualización. El panel web ya cubre el
  resto (pairing por código, sin scroll, SSE).
- Publicar en App Store requiere cuenta Apple Developer paga; para uso
  propio alcanza con firma personal de Xcode.
