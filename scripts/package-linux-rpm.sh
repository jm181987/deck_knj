#!/usr/bin/env bash
# Genera deck-knj-<version>-1.noarch.rpm (v0.20.0). Requiere rpmbuild.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(node -p "require('./package.json').version")"
OUT="${1:-dist}"
mkdir -p "$OUT"
TOP="$(mktemp -d)"
trap 'rm -rf "$TOP"' EXIT
mkdir -p "$TOP"/{BUILD,RPMS,SOURCES,SPECS,SRPMS}
tar --exclude=.git --exclude=data --exclude=dist --exclude=node_modules \
  -czf "$TOP/SOURCES/deck-knj-$VERSION.tar.gz" \
  src public scripts package.json README.md
cat > "$TOP/SPECS/deck-knj.spec" <<EOF
Name:           deck-knj
Version:        $VERSION
Release:        1%{?dist}
Summary:        Deck KNJ - panel tactil local
License:        MIT
BuildArch:      noarch
Requires:       nodejs >= 18

%description
Agente local que sirve un panel para controlar tu PC desde tu telefono.
Sin cuenta y sin nube: pairing local por QR.

%prep
%setup -q -c
tar -xzf %{_sourcedir}/deck-knj-$VERSION.tar.gz

%install
mkdir -p %{buildroot}/usr/lib/deck-knj %{buildroot}/usr/bin \\
  %{buildroot}/usr/lib/systemd/user
cp -r src public scripts package.json %{buildroot}/usr/lib/deck-knj/
printf '#!/usr/bin/env bash\nexec node /usr/lib/deck-knj/src/agent.js "\$@"\n' \\
  > %{buildroot}/usr/bin/deck-knj
chmod +x %{buildroot}/usr/bin/deck-knj
cat > %{buildroot}/usr/lib/systemd/user/deck-knj.service <<'UNIT'
[Unit]
Description=Deck KNJ (agente local)
After=network.target
[Service]
ExecStart=/usr/bin/deck-knj
Environment=DATA_DIR=%h/.local/share/deck-knj/data
Restart=on-failure
[Install]
WantedBy=default.target
UNIT

%files
/usr/lib/deck-knj
/usr/bin/deck-knj
/usr/lib/systemd/user/deck-knj.service
EOF
rpmbuild --define "_topdir $TOP" -bb "$TOP/SPECS/deck-knj.spec"
cp "$TOP"/RPMS/noarch/*.rpm "$OUT/"
echo "OK $OUT/deck-knj-$VERSION-1.noarch.rpm"
echo "Instalar: sudo dnf install ./$OUT/deck-knj-$VERSION-1.noarch.rpm"
echo "Servicio: systemctl --user enable --now deck-knj"
