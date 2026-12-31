#!/bin/sh
# Uji restore backup Litestream TANPA menimpa database produksi:
# restore ke file sementara, verifikasi integritas + hitung profil, lalu
# hapus file uji (kecuali --simpan).
#
# Pakai: sh deploy/restore-drill.sh [--simpan] [--harap-profil 24]
set -eu

cd "$(dirname "$0")/.."
# Compose tinggal di deploy/, .env tinggal di root: --env-file wajib agar
# interpolasi ${DOMAIN} terbaca. Semua pemanggilan compose lewat $COMPOSE.
COMPOSE="docker compose --env-file .env -f deploy/compose.yaml"

SIMPAN=0
HARAP_PROFIL=24
while [ $# -gt 0 ]; do
	case "$1" in
		--simpan) SIMPAN=1; shift ;;
		--harap-profil) HARAP_PROFIL="${2:-24}"; shift 2 ;;
		*) echo "Opsi tidak dikenal: $1" >&2; exit 1 ;;
	esac
done

gagal() {
	echo "BERHENTI: $1" >&2
	exit 1
}

command -v docker >/dev/null 2>&1 || gagal "Docker belum terpasang."
if [ -f litestream.yml ] && [ ! -f deploy/litestream.yml ]; then
	cp litestream.yml deploy/litestream.yml
fi
[ -f deploy/litestream.yml ] || gagal "deploy/litestream.yml belum ada; backup belum terkonfigurasi."
[ -f .env ] || gagal ".env belum ada."
grep -q '^LITESTREAM_BUCKET=..*' .env || gagal "LITESTREAM_BUCKET kosong di .env."

mkdir -p backups
STAMP="$(date +%Y%m%d-%H%M%S)"
HASIL="backups/restore-drill-${STAMP}.db"

echo "== Restore dari replica ke file sementara =="
$COMPOSE --profile backup run --rm --no-deps \
	--volume "$PWD/backups:/backups" litestream \
	restore -config /etc/litestream.yml -o "/backups/restore-drill-${STAMP}.db" /data/app.db

echo "== Verifikasi hasil restore =="
$COMPOSE run --rm --no-deps \
	--volume "$PWD/backups:/backups:ro" app \
	bun apps/server/scripts/cek-db.ts "/backups/restore-drill-${STAMP}.db" --harap-profil "$HARAP_PROFIL"

if [ "$SIMPAN" = "1" ]; then
	echo "File hasil restore disimpan: $HASIL"
else
	rm -f "$HASIL"
	echo "File uji dihapus. Backup terbukti bisa di-restore."
fi
