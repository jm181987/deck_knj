#!/usr/bin/env bash
# Deck KNJ - instalador local para macOS (doble clic).
set -euo pipefail
DEST="$HOME/Library/Application Support/DeckKNJ"
mkdir -p "$DEST"
cp -R "$(dirname "$0")/src" "$(dirname "$0")/public" "$DEST/"
cp "$(dirname "$0")/package.json" "$(dirname "$0")/start-deck.command" "$DEST/"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  echo "Descargando Node.js portable (una sola vez)..."
  ARCH=$(uname -m); [ "$ARCH" = arm64 ] || ARCH=x64
  curl -fsSL "https://nodejs.org/dist/v22.14.0/node-v22.14.0-darwin-$ARCH.tar.gz" | tar -xz -C "$DEST"
  mv "$DEST"/node-v22.14.0-darwin-* "$DEST/node"
  export PATH="$DEST/node/bin:$PATH"
fi
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$HOME/Library/LaunchAgents/site.knjpro.deck.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>site.knjpro.deck</string>
<key>ProgramArguments</key><array><string>$(command -v node)</string><string>$DEST/src/agent.js</string></array>
<key>WorkingDirectory</key><string>$DEST</string>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
</dict></plist>
EOF
launchctl unload "$HOME/Library/LaunchAgents/site.knjpro.deck.plist" 2>/dev/null || true
launchctl load "$HOME/Library/LaunchAgents/site.knjpro.deck.plist"
echo "Deck KNJ corriendo. Editor: http://localhost:8766/editor"
open http://localhost:8766/editor || true
