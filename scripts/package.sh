#!/usr/bin/env bash
# Empaquetado reproducible del agente Deck KNJ por SO (v0.10.0).
# Genera en dist/: zip Windows, tar.gz Linux (+ .desktop), zip macOS.
# Requiere Node >=18 en la PC destino (el paquete no trae Node adentro;
# ver docs/INSTALACION.md). Sin dependencias npm: se copia el código tal cual.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(node -p "require('./package.json').version")"
DIST="dist"
STAGE="$DIST/stage"
rm -rf "$STAGE"
mkdir -p "$STAGE/deck-knj" "$DIST"

copy_common() {
  local dest="$1"
  mkdir -p "$dest"
  cp -r src public "$dest/"
  cp package.json README.md LICENSE "$dest/" 2>/dev/null || cp package.json README.md "$dest/"
  mkdir -p "$dest/docs"
  cp docs/INSTALACION.md docs/PARIDAD.md "$dest/docs/" 2>/dev/null || true
  rm -rf "$dest/public/icons" # se regeneran al arrancar
}

# Windows: zip con start-deck.bat (doble clic) + autostart
copy_common "$STAGE/deck-knj-windows"
cp start-deck.bat scripts/autostart-windows.ps1 scripts/install-windows.bat "$STAGE/deck-knj-windows/"
mkdir -p "$STAGE/deck-knj-windows/scripts"
cp scripts/tray-windows.ps1 scripts/audio-windows.ps1 scripts/elevated-windows.ps1 scripts/stop-deck.ps1 "$STAGE/deck-knj-windows/scripts/"
(cd "$STAGE" && zip -qr "../deck-knj-$VERSION-windows.zip" deck-knj-windows)

# Linux: tar.gz con start-deck.sh + .desktop + autostart systemd
copy_common "$STAGE/deck-knj-linux"
cp start-deck.sh scripts/autostart-linux.sh scripts/install-linux.sh "$STAGE/deck-knj-linux/"
cat > "$STAGE/deck-knj-linux/deck-knj.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Deck KNJ
Comment=Panel táctil Deck KNJ (agente local)
Exec=bash -c "cd %k/.. && ./start-deck.sh"
Terminal=true
Categories=Utility;
DESKTOP
chmod +x "$STAGE/deck-knj-linux/start-deck.sh" "$STAGE/deck-knj-linux/autostart-linux.sh" "$STAGE/deck-knj-linux/install-linux.sh"
tar -czf "$DIST/deck-knj-$VERSION-linux.tar.gz" -C "$STAGE" deck-knj-linux

# macOS: zip con start-deck.command (doble clic) + LaunchAgent
copy_common "$STAGE/deck-knj-macos"
cp start-deck.command scripts/autostart-macos.sh scripts/install-macos.command "$STAGE/deck-knj-macos/"
chmod +x "$STAGE/deck-knj-macos/start-deck.command" "$STAGE/deck-knj-macos/autostart-macos.sh" "$STAGE/deck-knj-macos/install-macos.command"
(cd "$STAGE" && zip -qr "../deck-knj-$VERSION-macos.zip" deck-knj-macos)

rm -rf "$STAGE"
echo "Paquetes Deck KNJ $VERSION en $DIST/:"
ls -lh "$DIST"
