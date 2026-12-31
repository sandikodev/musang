# syntax=docker/dockerfile:1
# Build context adalah ROOT repo; file ini dipanggil sebagai
# deploy/Dockerfile (lihat deploy/compose.yaml). Layout di dalam image
# mencerminkan layout repo (apps/server/...) supaya path relatif script
# operasional dan migrasi tetap sama persis seperti di checkout.
# Image dasar dipin tag + digest (index multi-arch, diverifikasi dari
# registry publik 31 Desember 2026). Perbarui digest hanya lewat review:
#   docker buildx imagetools inspect oven/bun:1.4.4-slim
FROM oven/bun:1.4.4-slim@sha256:1846adf22496bd711036aae8be147e57bdebbaea2e5264e3e0b5af1db187d9a4 AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY apps/server/package.json apps/server/package.json
COPY apps/native/package.json apps/native/package.json
COPY packages/brand/package.json packages/brand/package.json
COPY packages/core/package.json packages/core/package.json
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1.4.4-slim@sha256:1846adf22496bd711036aae8be147e57bdebbaea2e5264e3e0b5af1db187d9a4 AS runtime
ARG APP_VERSION=dev
ARG GIT_SHA=unknown
LABEL org.opencontainers.image.title="Musang Online" \
	org.opencontainers.image.version="${APP_VERSION}" \
	org.opencontainers.image.revision="${GIT_SHA}"
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATABASE_PATH=/data/app.db
# Hanya dependensi produksi; devDependencies tidak masuk image runtime.
COPY package.json bun.lock bunfig.toml ./
COPY apps/server/package.json apps/server/package.json
COPY apps/native/package.json apps/native/package.json
COPY packages/brand/package.json packages/brand/package.json
COPY packages/core/package.json packages/core/package.json
RUN bun install --production --frozen-lockfile && rm -rf /root/.bun/install/cache
COPY --from=build /app/apps/server/build ./apps/server/build
# Yang dibutuhkan script operasional (migrasi, impor, sweep, cek DB) saja.
COPY apps/server/drizzle ./apps/server/drizzle
COPY apps/server/scripts ./apps/server/scripts
COPY packages/core/src ./packages/core/src
COPY packages/core/package.json ./packages/core/package.json
COPY apps/server/src/lib/server ./apps/server/src/lib/server
RUN mkdir -p /data && chown -R bun:bun /app /data
USER bun
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
	CMD bun -e "const r = await fetch('http://127.0.0.1:3000/healthz'); if (!r.ok) process.exit(1)"
CMD ["bun", "./apps/server/build"]
