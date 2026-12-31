#!/bin/sh
# Membuat/menambal .env produksi memakai Bun di container, jadi host VPS
# tidak perlu memasang runtime apa pun selain Docker.
# Secret tidak pernah dicetak ke layar/log.
#
# Pakai dari direktori aplikasi:
#   sh deploy/buat-secret.sh --domain musang.contoh.id --email admin@contoh.id
set -eu

cd "$(dirname "$0")/.."
[ -f apps/server/scripts/buat-secret.ts ] || {
	echo "BERHENTI: jalankan dari repo aplikasi (apps/server/scripts/buat-secret.ts tidak ditemukan)." >&2
	exit 1
}
command -v docker >/dev/null 2>&1 || {
	echo "BERHENTI: Docker belum terpasang. Jalankan deploy/bootstrap-vps.sh dulu." >&2
	exit 1
}

# Image Bun yang sama persis dengan deploy/Dockerfile (tag + digest terpin).
BUN_IMAGE="oven/bun:1.4.4-slim@sha256:1846adf22496bd711036aae8be147e57bdebbaea2e5264e3e0b5af1db187d9a4"
docker run --rm --network none \
	--user "$(id -u):$(id -g)" \
	--volume "$PWD:/app" \
	--workdir /app \
	"$BUN_IMAGE" bun apps/server/scripts/buat-secret.ts "$@"
chmod 600 .env
echo ".env siap dengan izin 600. Periksa DOMAIN di dalamnya sebelum deploy."
