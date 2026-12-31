#!/bin/sh
# Bootstrap VPS Debian/Ubuntu untuk Pantau Akun Muse.
# Idempoten: aman dijalankan ulang, tidak menghapus data apa pun.
#
# Pakai sebagai root di VPS baru:
#   sh deploy/bootstrap-vps.sh
# Opsi lewat env: DEPLOY_USER=deploy APP_DIR=/opt/pantau-akun-muse SSH_PORT=22
set -eu

DEPLOY_USER="${DEPLOY_USER:-deploy}"
APP_DIR="${APP_DIR:-/opt/pantau-akun-muse}"
SSH_PORT="${SSH_PORT:-22}"

gagal() {
	echo "BERHENTI: $1" >&2
	exit 1
}

[ "$(id -u)" = "0" ] || gagal "jalankan sebagai root (sudo sh deploy/bootstrap-vps.sh)."
[ -r /etc/os-release ] || gagal "/etc/os-release tidak ada; hanya Debian/Ubuntu yang didukung."
# shellcheck disable=SC1091
. /etc/os-release
case "${ID:-}" in
	debian | ubuntu) ;;
	*) gagal "OS ${ID:-tidak dikenal} tidak didukung script ini; pakai Debian 12+ atau Ubuntu 24.04+." ;;
esac
case "$(uname -m)" in
	x86_64) ARCH=amd64 ;;
	aarch64 | arm64) ARCH=arm64 ;;
	*) gagal "Arsitektur $(uname -m) tidak didukung; pakai amd64 atau arm64." ;;
esac

echo "== Memasang paket dasar dan Docker dari repo resmi Docker =="
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl gnupg ufw fail2ban git rsync unzip
install -m 0755 -d /etc/apt/keyrings
if [ ! -f /etc/apt/keyrings/docker.asc ]; then
	curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
	chmod a+r /etc/apt/keyrings/docker.asc
fi
echo "deb [arch=${ARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" \
	>/etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

echo "== Zona waktu Asia/Jakarta =="
if command -v timedatectl >/dev/null 2>&1; then
	timedatectl set-timezone Asia/Jakarta || echo "Peringatan: gagal mengatur zona waktu, lanjut."
fi

echo "== User deploy: ${DEPLOY_USER} =="
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
	useradd --create-home --shell /bin/bash "$DEPLOY_USER"
fi
usermod -aG docker "$DEPLOY_USER"
DEPLOY_HOME="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "${DEPLOY_HOME}/.ssh"
# Salin kunci SSH root hanya bila user deploy belum punya, agar tidak terkunci.
if [ -s /root/.ssh/authorized_keys ] && [ ! -s "${DEPLOY_HOME}/.ssh/authorized_keys" ]; then
	install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" \
		/root/.ssh/authorized_keys "${DEPLOY_HOME}/.ssh/authorized_keys"
	echo "Kunci SSH root disalin ke user ${DEPLOY_USER}."
fi

echo "== Direktori aplikasi: ${APP_DIR} =="
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR" "${APP_DIR}/backups"

echo "== Firewall: hanya SSH/${SSH_PORT}, 80, 443 =="
ufw default deny incoming
ufw default allow outgoing
ufw allow "${SSH_PORT}/tcp" comment "SSH"
ufw allow 80/tcp comment "HTTP untuk sertifikat dan redirect"
ufw allow 443/tcp comment "HTTPS"
ufw allow 443/udp comment "HTTP/3"
ufw --force enable

echo "== Layanan =="
if command -v systemctl >/dev/null 2>&1; then
	systemctl enable --now docker
	systemctl enable --now fail2ban || echo "Peringatan: fail2ban gagal start, periksa manual."
fi

docker --version
docker compose version
echo ""
echo "Bootstrap selesai. Langkah berikutnya sebagai user ${DEPLOY_USER}:"
echo "  1. Masukkan kode aplikasi ke ${APP_DIR} (git clone atau arsip)."
echo "  2. cd ${APP_DIR} && sh deploy/buat-secret.sh --domain <domain> --email <email-anda>"
echo "  3. Ikuti docs/deploy-vps.md dari langkah DNS dan deploy pertama."
echo "Catatan: logout/login ulang agar grup docker user ${DEPLOY_USER} aktif."
