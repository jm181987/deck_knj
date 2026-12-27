#!/usr/bin/env bash
# Compila DeckKNJMenuBar.app (v0.20.0). Requiere Xcode Command Line
# Tools (swiftc). Sin firma de Developer ID: Gatekeeper puede pedir
# clic derecho → Abrir la primera vez.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-dist}"
APP="$OUT/DeckKNJMenuBar.app"
mkdir -p "$APP/Contents/MacOS"
swiftc -O scripts/menubar-macos.swift -o "$APP/Contents/MacOS/DeckKNJMenuBar"
VERSION="$(node -p "require('./package.json').version" 2>/dev/null || echo 0.20.0)"
cat > "$APP/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>DeckKNJMenuBar</string>
  <key>CFBundleIdentifier</key><string>site.knjpro.deck.menubar</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
EOF
echo "OK $APP"
echo "Abrir: open $APP"
