# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Architecture-debt pass (ADR 0008/0009, see
  `docs/hutang-arsitektur.md`): MCP gains stateless Streamable HTTP
  loopback (`POST /mcp`, same tools as stdio, per-client
  `MUSANG_MCP_HTTP_TOKEN` min 32 constant-time, 503 without it, 401 on
  mismatch, body cap, no-store, non-loopback binds refused); CLI gains
  a real local daemon lifecycle (`musang start|stop|restart|logs`,
  process status as `musang daemon status` while `musang status`
  remains account status, pid-reuse protection, unmanaged
  Docker/systemd daemons reported honestly) and `musang mcp serve
  [stdio|http]`; dashboard gains explicit stale badges with data age,
  a sorted upcoming-reset calendar, and stale counts, with measured
  empty/loading/accessibility polish across auth, admin, and security
  pages; personas can be seeded idempotently from profile labels
  (`bun run server:persona-seed`, no full emails, empty role, never
  overwrites); gateway gains a stub-upstream end-to-end smoke harness
  (`bun run gateway:smoke`, no real key).

- Quota history, pace, additional tokens, export: dashboard shows a
  7/30-day SVG history chart per account from real `quota_snapshots`
  (honest empty state under two points), a pure pace estimate in
  `@musang/core` warns when quota is projected to exhaust before reset
  (only with enough data), check-in payload v1 gains optional
  `additionalUsedPercent` (migration `0004`, old payloads stay valid)
  shown as a separate meter plus combined remaining total, and
  `GET /api/v1/export?format=json|csv&days=30` exports history behind
  the surface token with labels only, no full emails.

- LLM gateway PAYG (ADR 0008 stage 3): `apps/gateway` loopback-only
  (public bind needs explicit opt-in) forwarding Chat Completions,
  Messages, and models streaming to the official Meta Model API with the
  user's own pay-as-you-go key (`MUSANG_MODEL_API_KEY`) behind a separate
  local harness token (`MUSANG_GATEWAY_TOKEN`); refuses when either is
  unset, never forwards client cookies/authorization, caps body size,
  records usage summary without storing prompts. CLI gains
  `musang gateway start|stop|restart|status|logs` (pidfile + log in the
  user data dir). No subscription pooling, session cookies, or sidecars.

- Agent bridge mailbox + persona registry (ADR 0008 stage 2): migration
  `0003` adds `personas` and `handoffs` tables; daemon API
  `GET /api/v1/personas`, `GET /api/v1/inbox`, `POST /api/v1/handoffs`,
  claim and transition endpoints behind a separate bridge bearer token
  (`MUSANG_BRIDGE_TOKEN`, endpoint refuses when unset, read-only surface
  token cannot write). Sends require an enabled mutual-watch link, are
  idempotent, size-capped and rate-limited; claims are atomic leases
  (hash-only token storage); message bodies are untrusted data. CLI gains
  `musang personas|inbox|send` (body via stdin) and MCP gains
  `persona_list`, `inbox_list`, `send_task`, `claim_task`,
  `complete_task`. Admin can edit personas; dashboard cards show them.

- Read-only surfaces (ADR 0008 stage 1): daemon `GET /api/v1/status`
  behind a bearer surface token (`MUSANG_SURFACE_TOKEN`, endpoint
  refuses when unset, labels instead of full emails, no-store),
  `apps/cli` (`musang status|accounts|best|health`, token only from
  `MUSANG_TOKEN` env, honest stubs for start/stop/restart/logs), and
  `apps/mcp` stdio MCP server (`musang_status`, `accounts_list`,
  `best_account`, `reset_times`, no write tools, no new dependencies).

### Changed

- Server application layer tidied (ADR 0008): routes and operational
  scripts are thin wrappers over application use-cases; db/schema/env/
  migrate adapters are reached only through the composition root
  `application/runtime.ts`, enforced by dependency-cruiser for both
  routes and scripts. Dashboard filtering/counts, admin result notices,
  sweep orchestration, env-file generation, and DB inspect/snapshot
  moved into tested application modules with no behavior change.

- Pure domain extracted to `packages/core` (`@musang/core`, ADR 0008):
  quota rules and pairing HMAC moved out of the server unchanged, plus
  persona/presence and mailbox handoff contracts with tested lifecycle
  transitions. The server consumes the package; dependency-cruiser now
  forbids core importing `apps/` or any framework/storage.

### Fixed

- Code-review hardening (S7): atomic check-in writes with race-safe
  duplicate/replay handling, concurrent alert evaluation without duplicates,
  latest-snapshot SQL instead of loading full history, outbox fetch timeouts,
  Web Push endpoint allowlist (SSRF guard), security headers (CSP,
  no-store, noindex + robots disallow for private instances), atomic
  first-admin/invite claims, request headers forwarded to Better Auth for
  rate limiting/audit, admin aggregate queries with list limits, and a
  `0002` index migration. Client JS trimmed back under the +10% budget
  (TOTP QR now rendered server-side): client build 703,909 bytes total,
  JS 224,288 bytes (+6.79% vs the 210,034-byte baseline), CSS 28,332 bytes.
- Re-review fixes: stale quota data is no longer claimed as "most ready"
  on the dashboard hero; the first-admin setup claim is cleared after use
  and can no longer re-grant admin to a later invitee with the same email;
  admin summary counts come from SQL aggregates over all rows (lists stay
  capped at 200 with an on-page note); starting TOTP while it is already
  enabled is refused with an accurate message; the unauthenticated 303
  redirect now carries the security headers.

### Added

- International open-source documentation: English-first README with banner,
  badges, demo GIF, and screenshot; Bahasa Indonesia twin (`README.id.md`);
  architecture guide and ADRs under `docs/`, operational guides next to
  their code (`deploy/README.md`, `apps/native/README.md`).
- Community files: MIT `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`
  (Contributor Covenant 2.1), `SECURITY.md`, issue forms, and a pull
  request template.
- **Native apps via Tauri 2** — one instance-picker shell
  (`apps/native/src-tauri/` + `apps/native/shell/`, identifier `dev.sandiko.musang`) for
  Windows (NSIS/MSI), macOS (universal `.app`/DMG), Linux
  (AppImage/deb/rpm), Android (APK/AAB), and iOS (`.app`). Remote instance
  pages get no native-bridge access (`core:default` capabilities only, no
  `remote.urls`); generated platform projects (`apps/native/src-tauri/gen/`) are not
  committed. Build guide: `apps/native/README.md`.
- **Manual-only trial-build workflow** (`.github/workflows/trial-build.yml`):
  `workflow_dispatch` with a platform choice, artifacts retained 14 days,
  no tag/GitHub Release/publish. Official signed releases remain an
  explicit owner decision.

### Changed

- **Monorepo structure** (ADR 0007): Bun workspaces `apps/server`,
  `apps/native`, `packages/brand`, plus `deploy/`, `tools/`, and
  `config/`; root shrank from 38 committed entries to only files that must
  live there. Root scripts keep working (`dev`/`build`/`verify`) with
  grouped English names (`server:`, `native:`, `brand:`, `db:`, `check:`).
  Compose is now invoked as
  `docker compose --env-file .env -f deploy/compose.yaml …` (deploy scripts
  already do this). No application behavior, schema, or API change.

- Repository renamed to `sandikodev/musang` (project name stays
  **Musang Online**, identifier `dev.sandiko.musang`); internal slugs
  (package/crate, Compose project and image, deploy paths) follow the
  short name. The landing site moved off `main` to the orphan `gh-pages`
  branch, published at <https://sandikodev.github.io/musang/> — `main`
  is source-only.
- Native direction changed from the originally proposed Capacitor APK to
  **Tauri 2 desktop + mobile** (ADR 0006 supersedes the native part of
  ADR 0005); the old manual APK release workflow and guide were removed.
- Renamed the project to **Musang Online** — _“Muse you musti liat, Muse
  watcher”_ (formerly “Pantau Akun Muse” during development): new civet
  mascot, logo, banner, demo GIF, and repository name `musang`.

## [0.1.0] - 2026-12-31

First public release: a mobile-first, self-hosted dashboard for monitoring
multiple Muse accounts without ever storing their passwords or session
cookies.

### Added

- **Dashboard** — mobile-first PWA listing every monitored profile sorted by
  readiness, with quota states (safe / low ≥ 80% / critical ≥ 95% / stale
  after 24 hours) and mutual-monitoring alerts.
- **Invite-only auth** — first admin via one-time `/setup` token; afterwards
  single-use, 24-hour, email-bound invitations only. Password (min. 12
  characters), passkey, and TOTP two-factor (QR, backup codes) via
  Better Auth.
- **Password-free pairing** — per-profile `checkin:write` tokens;
  `POST /api/checkin` with HMAC-SHA256 signature, 5-minute freshness window,
  anti-replay nonce, and idempotency key. Only SHA-256 hashes of pairing
  secrets are stored; tokens are revocable/rotatable per profile.
- **Admin console** (`/admin`) — add monitored accounts by email list,
  issue/revoke invitations, manage pairing tokens and per-profile access,
  audit log, alert-channel/outbox/backup status; roles enforced server-side.
- **Alerts** — Web Push per device (hand-rolled WebCrypto, RFC 8291/8292),
  optional Telegram and email-webhook fallbacks, outbox delivery with
  dedupe keys and retry backoff, automatic cleanup of dead subscriptions.
- **Stack** — SvelteKit 3 + Svelte 5 (runes) + TypeScript strict, Bun as the
  only runtime/package manager/test runner, Biome as the only
  formatter/linter, Tailwind CSS v4, Valibot, Drizzle over `bun:sqlite`
  (WAL). Node.js/npm/yarn/pnpm/TSX/JSX/React conventions are banned and
  enforced by a guard script and CI.
- **Self-hosting** — Docker Compose production stack (Caddy automatic
  HTTPS, app with no public port, alert sweep sidecar, optional Litestream
  backup to S3/R2 with 30-day retention), guided VPS bootstrap/deploy/
  rollback/restore-drill scripts, and a one-command Cloudflare Tunnel
  preview (`bun run server:preview-tunnel`).
- **Operations CLI** — add accounts, create/revoke pairing tokens and
  invitations, generate secrets and VAPID keys, verify/snapshot the
  database, sweep alerts — all via `bun run …` scripts.

[Unreleased]: https://github.com/sandikodev/musang/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/sandikodev/musang/releases/tag/v0.1.0
