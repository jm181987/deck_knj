#!/usr/bin/env bash
# Genera deck-knj_<version>_all.deb (v0.20.0). Requiere dpkg-deb.
# Instala en /usr/lib/deck-knj + /usr/bin/deck-knj y un servicio systemd
# de usuario de ejemplo. Node >=18 es dependencia declarada.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(node -p "require('./package.json').version")"
OUT="${1:-dist}"
mkdir -p "$OUT"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/DEBIAN" "$STAGE/usr/lib/deck-knj" "$STAGE/usr/bin" \
  "$STAGE/usr/lib/systemd/user" "$STAGE/usr/share/applications"
cp -r src public scripts package.json "$STAGE/usr/lib/deck-knj/"
cat > "$STAGE/usr/bin/deck-knj" <<'EOF'
#!/usr/bin/env bash
exec node /usr/lib/deck-knj/src/agent.js "$@"
EOF
chmod +x "$STAGE/usr/bin/deck-knj"
cat > "$STAGE/usr/lib/systemd/user/deck-knj.service" <<'EOF'
[Unit]
Description=Deck KNJ (agente local)
After=network.target

[Service]
ExecStart=/usr/bin/deck-knj
Environment=DATA_DIR=%h/.local/share/deck-knj/data
Restart=on-failure

[Install]
WantedBy=default.target
EOF
cat > "$STAGE/usr/share/applications/deck-knj.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Deck KNJ
Comment=Panel táctil local: tu PC desde tu teléfono
Exec=xdg-open http://localhost:8766/editor
Icon=deck-knj
Categories=Utility;
Terminal=false
EOF
cat > "$STAGE/DEBIAN/control" <<EOF
Package: deck-knj
Version: $VERSION
Section: utils
Priority: optional
Architecture: all
Depends: nodejs (>= 18)
Maintainer: KNJ <jorgitom18@gmail.com>
Description: Deck KNJ - panel tactil local
 Agente local que sirve un panel para controlar tu PC desde tu telefono.
 Sin cuenta y sin nube: pairing local por QR.
EOF
dpkg-deb --build --root-owner-group "$STAGE" "$OUT/deck-knj_${VERSION}_all.deb"
echo "OK $OUT/deck-knj_${VERSION}_all.deb"
echo "Instalar: sudo apt install ./$OUT/deck-knj_${VERSION}_all.deb"
echo "Servicio: systemctl --user enable --now deck-knj"
