# syntax=docker/dockerfile:1
FROM oven/bun:1.4.4-slim AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run --bun build

FROM oven/bun:1.4.4-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATABASE_PATH=/data/app.db
COPY package.json bun.lock bunfig.toml ./
RUN bun install --production --frozen-lockfile
COPY --from=build /app/build ./build
COPY drizzle ./drizzle
COPY scripts ./scripts
COPY src/lib ./src/lib
RUN mkdir -p /data && chown -R bun:bun /app /data
USER bun
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
	CMD bun -e "const r = await fetch('http://127.0.0.1:3000/healthz'); if (!r.ok) process.exit(1)"
CMD ["bun", "./build"]
