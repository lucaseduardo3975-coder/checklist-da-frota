#!/usr/bin/env bash
# Run only on a new, dedicated Ubuntu 24.04 VPS; never on the Windows notebook.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo 'Execute com sudo na VPS.'; exit 1; }
. /etc/os-release
[[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 ]] || { echo 'Este roteiro requer Ubuntu 24.04 LTS.'; exit 1; }
[[ ! -e /var/lib/checklist-frota/config.json ]] || { echo 'Checklist ja instalado. Nada foi alterado.'; exit 1; }
if command -v pg_lsclusters >/dev/null && [[ -n "$(pg_lsclusters --no-header)" ]]; then
  echo 'Ja existe um cluster PostgreSQL. Verifique a instalacao antes de continuar.'; exit 1
fi
apt-get update
apt-get install -y ca-certificates curl xz-utils python3 nginx certbot postgresql-common
install -d /usr/share/postgresql-common/pgdg
curl --fail --location --proto '=https' --tlsv1.2 \
  https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
cat >/etc/apt/sources.list.d/checklist-pgdg.sources <<EOF
Types: deb
URIs: https://apt.postgresql.org/pub/repos/apt
Suites: noble-pgdg
Architectures: $(dpkg --print-architecture)
Components: main
Signed-By: /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
EOF
apt-get update
apt-get install -y postgresql-18 postgresql-client-18
systemctl enable --now postgresql
# Fetch the current Node 24 LTS build and verify its published SHA-256.
if command -v node >/dev/null; then
  [[ "$(node -p 'process.versions.node.split(".")[0]')" == 24 ]] || {
    echo 'Existe outra versao de Node. Confira antes de substituir.'; exit 1;
  }
else
  case "$(dpkg --print-architecture)" in
    amd64) arch=x64;; arm64) arch=arm64;; *) echo 'Arquitetura nao suportada.'; exit 1;;
  esac
  stage=$(mktemp -d)
  trap 'rm -rf -- "$stage"' EXIT
  curl --fail --location --proto '=https' --tlsv1.2 https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o "$stage/SHASUMS256.txt"
  archive=$(awk -v ending="linux-${arch}.tar.xz" '$2 ~ (ending "$") {print $2}' "$stage/SHASUMS256.txt")
  [[ "$archive" =~ ^node-v24\.[0-9]+\.[0-9]+-linux-(x64|arm64)\.tar\.xz$ ]] || { echo 'Arquivo Node invalido.'; exit 1; }
  curl --fail --location --proto '=https' --tlsv1.2 "https://nodejs.org/dist/latest-v24.x/$archive" -o "$stage/$archive"
  (cd "$stage"; awk -v name="$archive" '$2 == name' SHASUMS256.txt | sha256sum --check --strict)
  install -d /opt/checklist-node24
  tar -xJf "$stage/$archive" --strip-components=1 -C /opt/checklist-node24
  for executable in node npm npx; do
    [[ ! -e "/usr/local/bin/$executable" ]] || { echo "Caminho ja existe: $executable"; exit 1; }
    ln -s "/opt/checklist-node24/bin/$executable" "/usr/local/bin/$executable"
  done
fi
npm install --global pnpm@11.25.0 --ignore-scripts --no-audit --no-fund
echo 'Dependencias instaladas. Proximo passo: sudo python3 servidor-vps/2-INSTALAR.py'
