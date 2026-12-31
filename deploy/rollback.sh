#!/bin/sh
# Rollback manual ke image versi sebelumnya, opsional sekalian database
# dari snapshot pra-deploy.
#
# Pakai:
#   sh deploy/rollback.sh <tag-image-lama>
#   sh deploy/rollback.sh <tag-image-lama> backups/pra-deploy-YYYYMMDD-HHMMSS.db
# Lihat tag yang tersedia: docker images musang
# Lihat riwayat deploy:    cat backups/riwayat-deploy.txt
set -eu

cd "$(dirname "$0")/.."
# Compose tinggal di deploy/, .env tinggal di root: --env-file wajib agar
# interpolasi ${DOMAIN} terbaca. Semua pemanggilan compose lewat $COMPOSE.
COMPOSE="docker compose --env-file .env -f deploy/compose.yaml"

TAG="${1:-}"
SNAPSHOT="${2:-}"
[ -n "$TAG" ] || {
	echo "Pakai: sh deploy/rollback.sh <tag-image-lama> [snapshot.db]" >&2
	docker images musang || true
	exit 1
}
docker image inspect "musang:$TAG" >/dev/null 2>&1 || {
	echo "BERHENTI: image musang:$TAG tidak ada di server ini." >&2
	exit 1
}

if [ -n "$SNAPSHOT" ]; then
	[ -f "$SNAPSHOT" ] || {
		echo "BERHENTI: snapshot tidak ditemukan: $SNAPSHOT" >&2
		exit 1
	}
	echo "== Verifikasi snapshot sebelum dipakai =="
	APP_IMAGE_TAG="$TAG" $COMPOSE run --rm --no-deps \
		--volume "$PWD/backups:/backups:ro" app \
		bun apps/server/scripts/cek-db.ts "/backups/$(basename "$SNAPSHOT")"
	echo "== Hentikan app+sweep, kembalikan database =="
	$COMPOSE stop app sweep
	STAMP="$(date +%Y%m%d-%H%M%S)"
	APP_IMAGE_TAG="$TAG" $COMPOSE run --rm --no-deps \
		--volume "$PWD/backups:/backups" app \
		sh -c 'cp /data/app.db "/data/app.db.sebelum-rollback-'"$STAMP"'" 2>/dev/null || true; cp "/backups/'"$(basename "$SNAPSHOT")"'" /data/app.db; rm -f /data/app.db-wal /data/app.db-shm'
	echo "Database lama disimpan sebagai app.db.sebelum-rollback-${STAMP} di volume."
fi

sed -i "s/^APP_IMAGE_TAG=.*/APP_IMAGE_TAG=$TAG/" .env
echo "== Start versi $TAG =="
APP_IMAGE_TAG="$TAG" $COMPOSE up -d app sweep caddy
sleep 5
$COMPOSE exec -T app bun -e \
	"const r = await fetch('http://127.0.0.1:3000/healthz'); if (!r.ok) process.exit(1); console.log('healthz ok')"
echo "Rollback selesai ke versi $TAG."
