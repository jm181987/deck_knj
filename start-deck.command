#!/usr/bin/env bash
# Deck KNJ — arranque del agente en macOS (doble clic desde Finder).
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "No se encontró Node.js. Instalalo (18 o más nuevo) desde https://nodejs.org"
  read -r -p "Enter para cerrar…"
  exit 1
fi
MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$MAJOR" -lt 18 ]; then
  echo "Tu Node.js es viejo ($MAJOR). Deck KNJ necesita Node 18 o más nuevo."
  read -r -p "Enter para cerrar…"
  exit 1
fi
echo "Deck KNJ: arrancando el agente…"
node src/agent.js
