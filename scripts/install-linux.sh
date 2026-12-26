#!/usr/bin/env bash
# Deck KNJ - instalador local para Linux (un comando).
# Instala en ~/.local/share/deck-knj, autostart systemd de usuario y
# arranca. Los datos son de ESTA PC y del telefono, no de un servidor.
set -euo pipefail
DEST="$HOME/.local/share/deck-knj"
mkdir -p "$DEST"
cp -r "$(dirname "$0")/src" "$(dirname "$0")/public" "$DEST/"
cp "$(dirname "$0")/package.json" "$(dirname "$0")/start-deck.sh" "$DEST/"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  echo "Descargando Node.js portable (una sola vez)..."
  ARCH=$(uname -m); [ "$ARCH" = aarch64 ] && ARCH=arm64 || ARCH=x64
  curl -fsSL "https://nodejs.org/dist/v22.14.0/node-v22.14.0-linux-$ARCH.tar.xz" | tar -xJ -C "$DEST"
  mv "$DEST"/node-v22.14.0-linux-* "$DEST/node"
  export PATH="$DEST/node/bin:$PATH"
fi
mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/deck-knj.service" <<EOF
[Unit]
Description=Deck KNJ (agente local)
[Service]
WorkingDirectory=$DEST
ExecStart=$(command -v node) src/agent.js
Restart=on-failure
[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload && systemctl --user enable --now deck-knj || (cd "$DEST" && nohup node src/agent.js >deck.log 2>&1 &)
echo "Deck KNJ corriendo. Editor: http://localhost:8766/editor"
echo "Escanea el QR (en el editor > Acceso) con la app del telefono."
xdg-open http://localhost:8766/editor >/dev/null 2>&1 || true
