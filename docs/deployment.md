# Deployment

Pantau Akun Muse is a single Bun process with a SQLite file
(`bun:sqlite` + Drizzle, SvelteKit `adapter-bun`), a one-minute alert sweep,
and optional Litestream backup. That shape decides where it can run as-is:

| Path                                   | Status                                                                        | Cost estimate                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Local with Bun                         | **Tested** (migrate + start, `/healthz`, auth flow tests)                     | $0                                                               |
| Docker quickstart (localhost)          | Compose file syntax-checked; **not run** in the dev sandbox (no Docker there) | $0                                                               |
| Docker self-hosted / VPS (Caddy HTTPS) | Shipped (`compose.yaml`, `deploy/`); **not run** in the dev sandbox           | A small VPS, roughly $4–6/mo                                     |
| Cloudflare Workers + D1                | **Not implemented, not tested** — portable profile below                      | $0 free tier on paper; budget $5/mo (see CPU note)               |
| Vercel + Neon Postgres                 | **Not implemented, not tested** — portable profile below                      | $0 Hobby + Neon free (non-commercial only); Pro from $20/seat/mo |

Honest constraint: `bun:sqlite` and `adapter-bun` do not run on Cloudflare
Workers or Vercel Functions. Those two paths are a separate migration
profile, sketched concretely below with config templates, deliberately not
merged into the main stack: they need a second database wiring (and, for
Vercel, a non-Bun runtime, which this repo's conventions forbid), and they
cannot be verified without real Cloudflare/Vercel accounts. Nothing in the
main stack is compromised for them.

Every path needs the same secrets, generated locally and never committed:
`BETTER_AUTH_SECRET`, `SETUP_TOKEN`, `PAIRING_MASTER_SECRET` (plus optional
VAPID keys for Web Push and alert-channel tokens; see `.env.example`).
`BETTER_AUTH_URL` must be the exact public origin — passkeys are bound to
its host, so pick the final domain before enrolling passkeys.

First run on any path: open `/setup`, create the first admin with
`SETUP_TOKEN`, then invite everyone else from `/admin` (single invite, or
bulk invite by pasting a list of emails). Registration is invite-only;
there is no public sign-up.

## 1. Local with Bun (tested)

Requires Bun ≥ 1.4. No other runtime is used or needed.

```sh
bun install --frozen-lockfile
bun scripts/buat-secret.ts        # creates .env (mode 600) with random secrets
# Edit .env: set BETTER_AUTH_URL=http://localhost:3000 for local use.
bun run db:migrate                # creates ./data/app.db
bun run build
bun run start                     # http://localhost:3000
```

Then open `http://localhost:3000/setup` and paste `SETUP_TOKEN` from your
own `.env`. For development instead of a production build:
`bun run dev`. The alert sweep is a separate one-shot job; run
`bun scripts/sweep-alerts.ts` on a one-minute timer if you want alerts
locally (production does this for you, see below).

## 2. Docker

### Quickstart, one command (localhost only)

Only Docker is required on the host — secrets are generated inside a
throwaway Bun container, so no host runtime is installed:

```sh
sh deploy/buat-secret.sh && docker compose -f compose.quickstart.yaml up --build
```

Open `http://localhost:3000/setup`; the setup token is `SETUP_TOKEN` in
the generated `.env`. The app binds to `127.0.0.1` only, migrations run
automatically on start, and data lives in the `quickstart-data` volume.
Use `QUICKSTART_PORT=8080 docker compose -f compose.quickstart.yaml up`
if port 3000 is taken. This is for trying the app, not for production:
no HTTPS, no sweep, no backup.

### Self-hosted production (VPS)

`compose.yaml` is the production shape: Caddy (automatic HTTPS) in front
of the app, a sweep sidecar every minute, and optional Litestream backup
to S3/R2 (`docker compose --profile backup up -d`). The app port is never
published; only Caddy's 80/443 are. Step-by-step for a fresh VPS
(bootstrap, DNS, secrets, deploy, rollback, restore drill) is in
[`deploy-vps.md`](deploy-vps.md). Any host that runs Docker Compose —
a VPS, a home server, a NAS — can run the same file; point `DOMAIN` in
`.env` at a hostname that resolves to it.

## 3. Cloudflare Workers + D1 (portable profile, not implemented)

D1 is hosted SQLite, so this is the closer port: the Drizzle schema
(`drizzle-orm/sqlite-core`) and the SQL in `drizzle/*.sql` carry over.
Template: [`deploy/cloudflare/wrangler.toml.example`](../deploy/cloudflare/wrangler.toml.example).

Code changes required, as one separate migration:

1. Swap `@sveltejs/adapter-bun` for `@sveltejs/adapter-cloudflare` in
   `vite.config.ts` (keep it switchable by env var so the Bun build stays
   the default).
2. Replace the `bun:sqlite` singleton in `src/lib/server/db.ts` with
   `drizzle-orm/d1` over the `DB` binding from `event.platform.env`;
   the DB handle becomes per-request instead of a module singleton, so
   `auth()`/`getDb()` call sites in `src/hooks.server.ts` and routes
   must receive it explicitly.
3. `src/lib/server/env.ts` reads `process.env`; on Workers, secrets and
   vars arrive via the platform env (`wrangler secret put …`), so env
   parsing must take an injected record.
4. `src/lib/server/migrate.ts` reads `drizzle/*.sql` from disk; use
   `wrangler d1 migrations apply` instead and drop the runtime migrator.
5. The sweep (`scripts/sweep-alerts.ts`) becomes a `scheduled` handler
   behind the Cron Trigger already sketched in the template; the CLI
   scripts in `scripts/` stay Bun-local tools against an exported DB.
6. Litestream goes away; rely on D1 Time Travel (7 days on free) plus
   periodic `wrangler d1 export` for off-platform backup.

Free-tier estimate (vendor limits checked 31 December 2026): Workers Free
allows 100k requests/day; D1 free allows 5M rows read and 100k rows
written per day, 5 GB total storage, 500 MB per database — far above
this app's traffic. The catch is CPU: Workers Free allows 10 ms CPU per
request, and Better Auth password hashing alone will likely exceed that,
so logins may fail on the free plan. Budget for Workers Paid at
$5/mo; treat $0 as "try it and measure", not a promise. **Untested:**
no part of this profile has been built or run.

## 4. Vercel + Neon Postgres (portable profile, not implemented)

Vercel Functions have no persistent disk and no Bun runtime, so this is
the bigger port: the database must move to Postgres.
Template: [`deploy/vercel/vercel.json.example`](../deploy/vercel/vercel.json.example)
(copy to `vercel.json` at the repo root as part of the migration).

Code changes required, as one separate migration:

1. Swap `adapter-bun` for `@sveltejs/adapter-vercel`. Its functions run
   on Vercel's Node runtime, which breaks this repo's Bun-only
   convention — that is the main reason this profile is not in the main
   stack. Accepting it is a deliberate, separate decision.
2. Rewrite `src/lib/server/schema.ts` from `drizzle-orm/sqlite-core` to
   `drizzle-orm/pg-core` (booleans, timestamps, defaults differ) and
   regenerate migrations for Postgres; `drizzle/*.sql` does not carry
   over. Point Drizzle at Neon (`drizzle-orm/neon-http` or
   `node-postgres`) with a `DATABASE_URL` secret, per-request like the
   Cloudflare profile. Better Auth's Drizzle adapter provider becomes
   `pg`.
3. Same env-injection change as Cloudflare (Vercel project env vars
   instead of `.env`), and no runtime migrator — run migrations from CI
   or locally against Neon before deploy.
4. The one-minute sweep does not fit Vercel Hobby cron (daily only).
   Options: a protected `/api/cron/sweep` route hit every minute by an
   external scheduler, or Vercel Pro cron. The template's daily cron is
   a placeholder, not equivalent behaviour.
5. No Litestream and no local files: backups are Neon's point-in-time
   restore; anything file-based must move to object storage.

Free-tier estimate (vendor limits checked 31 December 2026): Vercel
Hobby is $0 with 1M function invocations and 100 GB transfer per month,
but is licensed for personal, non-commercial use only; Neon free gives
1 GB storage and 100 compute-hours per project per month, which fits
this app easily. A commercial deployment means Vercel Pro
($20/seat/mo) plus Neon usage pricing. **Untested:** no part of this
profile has been built or run.
