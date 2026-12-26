#!/usr/bin/env bash
# Deck KNJ — arranque automático en Linux con systemd de usuario.
# Uso: bash scripts/autostart-linux.sh
# Para quitarlo: systemctl --user disable --now deck-knj
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ]; then
  echo "No se encontró Node.js en el PATH."
  exit 1
fi
UNIT_DIR="$HOME/.config/systemd/user"
mkdir -p "$UNIT_DIR"
cat > "$UNIT_DIR/deck-knj.service" <<UNIT
[Unit]
Description=Deck KNJ - agente local
After=network-online.target

[Service]
WorkingDirectory=$ROOT
ExecStart=$NODE_BIN $ROOT/src/agent.js
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now deck-knj.service
echo "Listo: deck-knj.service activo. Estado: systemctl --user status deck-knj"
echo "Logs: journalctl --user -u deck-knj -f"
