#!/usr/bin/env bash
# Deck KNJ — arranque automático en macOS con LaunchAgent.
# Uso: bash scripts/autostart-macos.sh
# Para quitarlo: launchctl bootout gui/$(id -u)/site.knjpro.deck y borrar el plist.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ]; then
  echo "No se encontró Node.js en el PATH."
  exit 1
fi
PLIST="$HOME/Library/LaunchAgents/site.knjpro.deck.plist"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>site.knjpro.deck</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$ROOT/src/agent.js</string>
  </array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/deck-knj.log</string>
  <key>StandardErrorPath</key><string>/tmp/deck-knj.log</string>
</dict>
</plist>
PLISTEOF
launchctl bootout "gui/$(id -u)/site.knjpro.deck" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Listo: Deck KNJ arranca al iniciar sesión. Logs en /tmp/deck-knj.log"
