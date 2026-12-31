# Architecture

Pantau Akun Muse is a small, self-hosted, mobile-first dashboard for
monitoring multiple Muse accounts — quota, status, and mutual watchfulness —
without ever storing a monitored account's password or session cookie.

This document describes how the pieces fit together. Decisions and their
reasoning live in the ADRs under [`docs/adr/`](adr/0001-stack-opsi-a.md);
deployment lives in [`deploy-vps.md`](deploy-vps.md) and
[`runbook.md`](runbook.md).

## System overview

```text
                         ┌────────────────────────────────────────────┐
   Browser / PWA ───────►│ Caddy 2.11.9 (automatic HTTPS, 80/443)     │
   Check-in clients ────►│   HSTS, 1 MB body cap, health-checked proxy│
                         └──────────────────┬─────────────────────────┘
                                            │ app:3000 (no public port)
                         ┌──────────────────▼─────────────────────────┐
                         │ App: SvelteKit 3 on Bun (adapter-bun)      │
                         │   routes → application → domain            │
                         │   Better Auth · Valibot · Drizzle          │
                         └──────────────────┬─────────────────────────┘
                                            │ bun:sqlite (WAL)
                         ┌──────────────────▼─────────────────────────┐
                         │ SQLite file on the app-data volume         │
                         └──────┬───────────────────────┬─────────────┘
                                │                       │
                 Litestream 0.5.21 (backup profile)     │ shared volume
                                ▼                       ▼
                         S3 / R2 (30-day        Sweep sidecar (every minute)
                         retention)             alerts + outbox ──► Web Push
                                                                    Telegram
                                                                    email webhook
```

Production is one small VPS running Docker Compose. Only Caddy opens ports
(80/443); the app container is read-only, non-root, capability-dropped, and
resource-limited. Third-party images (Bun, Caddy, Litestream) are pinned by
tag **and** digest.

## Stack

| Layer                                   | Choice                                            |
| --------------------------------------- | ------------------------------------------------- |
| Framework                               | SvelteKit 3 + Svelte 5 (runes), TypeScript strict |
| Runtime / package manager / test runner | Bun 1.4.4 — the only one                          |
| Formatter / linter / import organizer   | Biome — the only one                              |
| Styling                                 | Tailwind CSS v4                                   |
| Validation                              | Valibot at every boundary (env, payloads, forms)  |
| Auth                                    | Better Auth, invite-only, passkey + TOTP          |
| Database                                | Drizzle ORM over `bun:sqlite`, WAL mode           |
| Backup                                  | Litestream → S3/R2                                |
| Edge                                    | Caddy (automatic HTTPS)                           |
| Adapter                                 | `@sveltejs/adapter-bun`                           |

Node.js, npm, yarn, pnpm, TSX/JSX, React, ESLint, and Prettier are banned
repo-wide and enforced by `bun run larangan` plus CI
([ADR 0001](adr/0001-stack-opsi-a.md)). Where a conventional library would
drag in Node tooling, the project implements the piece directly on Bun/
WebCrypto instead — Web Push ([ADR 0004](adr/0004-web-push-webcrypto.md)),
PWA icons, hand-written SQL migrations
([ADR 0003](adr/0003-migrasi-manual-dan-typescript-6.md)).

## Code layout and dependency rules

```text
src/routes/            thin: load/action/endpoint → application use-cases
src/lib/domain/        pure: quota rules, alert rules, pairing HMAC
src/lib/server/        auth, db, env, application (use-cases), Drizzle schema
src/lib/ui/            presentational components
src/service-worker/    caches shell/assets only, never private data
scripts/               migrate, import, add account, token, invite, sweep, …
deploy/                VPS bootstrap, deploy/rollback, secrets, restore drill
drizzle/               committed, hand-written, reviewed SQL migrations
docs/adr/              architecture decision records
```

Dependency direction is enforced by dependency-cruiser (`bun run deps:check`):
routes → application → domain; UI components never import server code; the
domain layer imports nothing from the server. All timestamps are stored as
UTC epoch milliseconds and displayed in Asia/Jakarta.

## Main flows

### Sign-in and invitations

1. First run: `/setup` creates the first admin, gated by `SETUP_TOKEN`.
   After that, public registration is closed.
2. An admin invites each person individually (email + role
   `admin`/`member`/`viewer`). The invitation link (`/undangan/<token>`) is
   single-use, expires after 24 hours, only works for the invited email
   address, and can be revoked. Only a hash of the token is stored.
3. Users sign in with password (min. 12 characters) and/or passkey, and can
   enable TOTP (QR + backup codes, verified before activation) and Web Push
   per device under `/keamanan`. Passkeys are bound to the deployment
   domain (`BETTER_AUTH_URL`), so choose a stable domain.

### Monitored profiles and check-ins

A monitored profile is just an email label plus quota/status data — it holds
no credentials. Each profile can be issued pairing tokens (scope
`checkin:write` only). A check-in client sends a signed
`POST /api/checkin`; the server verifies the HMAC signature, timestamp
freshness (5-minute window), nonce uniqueness, and idempotency key, then
records the quota snapshot, updates profile status/last-seen, writes an
activity event, and re-evaluates alerts. Full contract:
[`pairing-api.md`](pairing-api.md) and
[ADR 0002](adr/0002-pairing-tanpa-kredensial.md).

### Quota states and alerts

The pure domain layer classifies each profile as safe, low (≥ 80% used),
critical (≥ 95%), stale (no report for 24 hours), or no-data, and sorts the
dashboard by readiness. Desired alerts (low quota, critical quota, stale
data) are evaluated on check-in and by the sweep sidecar every minute.
Deliveries go through an outbox — one row per recipient/subscription, with
dedupe keys and claim tokens to prevent double-sends, retry with backoff,
and automatic cleanup of dead push subscriptions (404/410). Channels: Web
Push (primary), Telegram and email webhook (optional fallbacks).

### Admin console

`/admin` (admin role, enforced on the server) covers: adding monitored
accounts by pasting an email list, issuing/revoking invitations, pairing
token issue/revoke/rotate, per-profile access, the audit log, and
alert-channel/outbox/backup status. Secrets (invitation links, pairing
tokens) are shown exactly once.

### Health and operations

- `GET /healthz` — liveness (used by Caddy and the Docker healthcheck).
- `GET /readyz` — readiness: database reachable, profile count, version.
- CLI scripts (`bun run …`) cover migrations, imports, account/token/invite
  management, secret and VAPID generation, database check/snapshot, and the
  alert sweep. See the README command table.

## Data model (sketch)

SQLite tables, mirrored between hand-written migrations in `drizzle/` and
the Drizzle schema in `src/lib/server/schema.ts`:

- Auth (Better Auth): `user`, `session`, `account`, `verification`,
  `twoFactor`, `passkey`, plus project tables `invites`, `audit_log`,
  `settings`.
- Monitoring: `monitored_profiles`, `profile_access`, `watch_links`,
  `pairing_tokens` (hash only), `checkins`, `quota_snapshots`,
  `activity_events`.
- Alerting: `alerts`, `push_subscriptions`, `alert_deliveries` (outbox).

## Security invariants

- A monitored account's muse.ai password/session cookie is never accepted,
  stored, or transmitted. There is no field for one.
- Pairing secrets exist only as SHA-256 hashes at rest; the secret is
  derived from a server-side master secret, so a leaked database alone
  cannot forge check-ins.
- Secrets live in a `600` `.env` on the server, generated on the server,
  never printed by the UI or logs, never committed. See
  [`configuration.md`](configuration.md) and [`../SECURITY.md`](../SECURITY.md).
