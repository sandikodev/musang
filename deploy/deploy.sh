#!/bin/sh
# Deploy / update Musang Online di VPS.
#
# Pakai dari direktori aplikasi sebagai user deploy:
#   sh deploy/deploy.sh                                  # kode yang ada di direktori ini
#   sh deploy/deploy.sh --arsip musang-app.zip # dari arsip zip/tar.gz
#   sh deploy/deploy.sh --ekspor ekspor-space-v1.json    # impor 24 akun (instalasi pertama)
#   sh deploy/deploy.sh --backup                         # sekalian aktifkan Litestream
#
# Alur: periksa prasyarat -> perbarui kode -> build image bertag git SHA ->
# snapshot DB -> migrasi -> impor awal (sekali) -> start -> healthcheck.
# Bila healthcheck gagal dan ada versi sebelumnya, rollback otomatis ke
# image + snapshot DB sebelumnya. Data tidak pernah dihapus script ini.
set -eu

cd "$(dirname "$0")/.."
# Compose tinggal di deploy/, .env tinggal di root: --env-file wajib agar
# interpolasi ${DOMAIN} terbaca. Semua pemanggilan compose lewat $COMPOSE.
COMPOSE="docker compose --env-file .env -f deploy/compose.yaml"

APP_DIR="$PWD"
ARSIP=""
EKSPOR=""
IMPO_ULANG=0
AKTIFKAN_BACKUP=0

while [ $# -gt 0 ]; do
	case "$1" in
		--arsip) ARSIP="${2:-}"; shift 2 ;;
		--ekspor) EKSPOR="${2:-}"; shift 2 ;;
		--impor-ulang) IMPO_ULANG=1; shift ;;
		--backup) AKTIFKAN_BACKUP=1; shift ;;
		*) echo "Opsi tidak dikenal: $1" >&2; exit 1 ;;
	esac
done

gagal() {
	echo "BERHENTI: $1" >&2
	exit 1
}

env_nilai() {
	# Ambil nilai KEY dari .env tanpa mencetak secret ke log pemanggil.
	sed -n "s/^$1=//p" .env | tail -n 1
}

echo "== Periksa prasyarat =="
command -v docker >/dev/null 2>&1 || gagal "Docker belum terpasang. Jalankan deploy/bootstrap-vps.sh."
docker compose version >/dev/null 2>&1 || gagal "Plugin docker compose tidak tersedia."
[ -f .env ] || gagal ".env belum ada. Jalankan: sh deploy/buat-secret.sh --domain <domain> --email <email>"
DOMAIN="$(env_nilai DOMAIN)"
[ -n "$DOMAIN" ] && [ "$DOMAIN" != "musang.contoh.id" ] ||
	gagal "DOMAIN di .env masih kosong/contoh. Isi domain asli dulu."
for kunci in BETTER_AUTH_SECRET SETUP_TOKEN PAIRING_MASTER_SECRET; do
	[ -n "$(env_nilai "$kunci")" ] || gagal "$kunci kosong di .env. Jalankan deploy/buat-secret.sh."
done
if [ "$AKTIFKAN_BACKUP" = "1" ]; then
	# Layout lama: litestream.yml di root. Salin (bukan pindah) ke deploy/
	# agar instalasi lama tetap jalan tanpa langkah manual.
	if [ -f litestream.yml ] && [ ! -f deploy/litestream.yml ]; then
		cp litestream.yml deploy/litestream.yml
	fi
	[ -f deploy/litestream.yml ] || gagal "deploy/litestream.yml belum ada. Salin dari deploy/litestream.yml.example dan isi LITESTREAM_* di .env."
	[ -n "$(env_nilai LITESTREAM_BUCKET)" ] || gagal "LITESTREAM_BUCKET kosong di .env."
fi
mkdir -p backups

echo "== Perbarui kode =="
if [ -n "$ARSIP" ]; then
	[ -f "$ARSIP" ] || gagal "Arsip tidak ditemukan: $ARSIP"
	TMP_KODE="$(mktemp -d)"
	trap 'rm -rf "$TMP_KODE"' EXIT
	case "$ARSIP" in
		*.zip) unzip -q "$ARSIP" -d "$TMP_KODE" ;;
		*.tar.gz | *.tgz) tar -xzf "$ARSIP" -C "$TMP_KODE" ;;
		*) gagal "Format arsip harus .zip atau .tar.gz." ;;
	esac
	# Arsip kadang berisi satu folder pembungkus; ratakan bila begitu.
	SUMBER="$TMP_KODE"
	if [ ! -f "$SUMBER/deploy/compose.yaml" ]; then
		for calon in "$TMP_KODE"/*/; do
			[ -f "${calon}deploy/compose.yaml" ] && SUMBER="${calon%/}" && break
		done
	fi
	[ -f "$SUMBER/deploy/compose.yaml" ] || gagal "Arsip tidak berisi deploy/compose.yaml; bukan arsip aplikasi ini."
	rsync -a --delete \
		--exclude .env --exclude '.env.*' --exclude litestream.yml --exclude deploy/litestream.yml \
		--exclude backups/ --exclude data/ --exclude 'ekspor*.json' \
		--exclude .git/ --exclude .impor-awal-selesai \
		"$SUMBER/" "$APP_DIR/"
elif [ -d .git ]; then
	git pull --ff-only || echo "Peringatan: git pull gagal, memakai kode yang ada."
fi

GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M%S)"
TAG_BARU="$GIT_SHA"
TAG_LAMA="$(env_nilai APP_IMAGE_TAG)"
[ -n "$TAG_LAMA" ] || TAG_LAMA="latest"
echo "Versi baru: $TAG_BARU (sebelumnya: $TAG_LAMA)"

echo "== Build image =="
APP_IMAGE_TAG="$TAG_BARU" GIT_SHA="$GIT_SHA" $COMPOSE build app

echo "== Snapshot database sebelum migrasi =="
STAMP="$(date +%Y%m%d-%H%M%S)"
SNAPSHOT=""
if docker volume ls --format '{{.Name}}' | grep -q '_app-data$'; then # volume app-data (nama proyek apa pun) = instalasi yang sudah ada
	SNAPSHOT="backups/pra-deploy-${STAMP}.db"
	if APP_IMAGE_TAG="$TAG_BARU" $COMPOSE run --rm --no-deps \
		--volume "$APP_DIR/backups:/backups" app \
		sh -c 'test -f /data/app.db && bun apps/server/scripts/snapshot-db.ts /data/app.db "/backups/'"pra-deploy-${STAMP}.db"'"'; then
		echo "Snapshot tersimpan: $SNAPSHOT"
	else
		echo "Belum ada database (instalasi pertama), snapshot dilewati."
		SNAPSHOT=""
	fi
fi

rollback() {
	echo "== ROLLBACK ke versi sebelumnya: $TAG_LAMA ==" >&2
	if [ "$TAG_LAMA" = "$TAG_BARU" ] || ! docker image inspect "musang:$TAG_LAMA" >/dev/null 2>&1; then
		echo "Tidak ada image sebelumnya untuk rollback. Container dihentikan, data utuh." >&2
		$COMPOSE stop app sweep || true
		return
	fi
	if [ -n "$SNAPSHOT" ] && [ -f "$SNAPSHOT" ]; then
		$COMPOSE stop app sweep || true
		APP_IMAGE_TAG="$TAG_LAMA" $COMPOSE run --rm --no-deps \
			--volume "$APP_DIR/backups:/backups" app \
			sh -c 'cp /data/app.db "/data/app.db.sebelum-rollback-'"$STAMP"'" 2>/dev/null || true; cp "/backups/'"pra-deploy-${STAMP}.db"'" /data/app.db; rm -f /data/app.db-wal /data/app.db-shm'
		echo "Database dikembalikan dari snapshot pra-deploy."
	fi
	sed -i "s/^APP_IMAGE_TAG=.*/APP_IMAGE_TAG=$TAG_LAMA/" .env
	APP_IMAGE_TAG="$TAG_LAMA" $COMPOSE up -d app sweep caddy
	echo "Rollback selesai. Periksa: $COMPOSE ps && $COMPOSE logs app" >&2
}

echo "== Migrasi database =="
if ! APP_IMAGE_TAG="$TAG_BARU" $COMPOSE run --rm --no-deps app bun apps/server/scripts/migrate.ts; then
	rollback
	gagal "Migrasi gagal; sudah rollback."
fi

if [ -n "$EKSPOR" ]; then
	if [ -f .impor-awal-selesai ] && [ "$IMPO_ULANG" = "0" ]; then
		echo "Impor awal sudah pernah dilakukan, dilewati. Pakai --impor-ulang bila memang perlu."
	else
		[ -f "$EKSPOR" ] || gagal "File ekspor tidak ditemukan: $EKSPOR"
		EKSPOR_ABS="$(cd "$(dirname "$EKSPOR")" && pwd)/$(basename "$EKSPOR")"
		echo "== Impor akun dari ekspor (idempoten) =="
		APP_IMAGE_TAG="$TAG_BARU" $COMPOSE run --rm --no-deps \
			--volume "$EKSPOR_ABS:/tmp/ekspor.json:ro" app \
			bun apps/server/scripts/import-space.ts /tmp/ekspor.json
		touch .impor-awal-selesai
	fi
fi

echo "== Start layanan =="
sed -i "s/^APP_IMAGE_TAG=.*/APP_IMAGE_TAG=$TAG_BARU/" .env
sed -i "s/^GIT_SHA=.*/GIT_SHA=$GIT_SHA/" .env
if [ "$AKTIFKAN_BACKUP" = "1" ]; then
	$COMPOSE --profile backup up -d
else
	$COMPOSE up -d app sweep caddy
fi

echo "== Healthcheck =="
SEHAT=0
i=0
while [ $i -lt 30 ]; do
	if $COMPOSE exec -T app bun -e \
		"const a = await fetch('http://127.0.0.1:3000/healthz'); const b = await fetch('http://127.0.0.1:3000/readyz'); if (!a.ok || !b.ok) process.exit(1)" \
		>/dev/null 2>&1; then
		SEHAT=1
		break
	fi
	i=$((i + 1))
	sleep 2
done
if [ "$SEHAT" != "1" ]; then
	$COMPOSE logs --tail 50 app || true
	rollback
	gagal "Healthcheck gagal setelah 60 detik; sudah rollback."
fi
echo "Aplikasi sehat di container."

if command -v curl >/dev/null 2>&1; then
	if curl -fsS --max-time 15 "https://${DOMAIN}/healthz" >/dev/null; then
		echo "HTTPS publik sehat: https://${DOMAIN}"
	else
		echo "Peringatan: https://${DOMAIN}/healthz belum menjawab."
		echo "Periksa DNS mengarah ke VPS ini dan port 80/443 terbuka; sertifikat butuh beberapa menit pertama kali."
	fi
fi

printf '%s %s snapshot=%s\n' "$STAMP" "$TAG_BARU" "${SNAPSHOT:-tidak-ada}" >>backups/riwayat-deploy.txt
docker image prune -f >/dev/null 2>&1 || true
echo ""
echo "Deploy selesai: versi $TAG_BARU di https://${DOMAIN}"
echo "Pertama kali? Buka https://${DOMAIN}/setup untuk membuat admin pertama."
echo "Status: $COMPOSE ps | Log: $COMPOSE logs -f app"
