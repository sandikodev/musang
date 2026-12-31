# Architecture

Musang Online is a small, self-hosted, mobile-first dashboard for
monitoring multiple Muse accounts — quota, status, and mutual watchfulness —
without ever storing a monitored account's password or session cookie.

This document describes how the pieces fit together. Decisions and their
reasoning live in the ADRs under [`docs/adr/`](adr/0001-stack-opsi-a.md);
deployment and operations live in [`deploy/README.md`](../deploy/README.md).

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
| Native shell                            | Tauri 2 (Windows/macOS/Linux/Android/iOS)         |

Node.js, npm, yarn, pnpm, TSX/JSX, React, ESLint, and Prettier are banned
repo-wide and enforced by `bun run check:forbidden` plus CI
([ADR 0001](adr/0001-stack-opsi-a.md)). Where a conventional library would
drag in Node tooling, the project implements the piece directly on Bun/
WebCrypto instead — Web Push ([ADR 0004](adr/0004-web-push-webcrypto.md)),
PWA icons, hand-written SQL migrations
([ADR 0003](adr/0003-migrasi-manual-dan-typescript-6.md)).

## Code layout and dependency rules

```text
apps/server/           SvelteKit + Bun server (workspace @musang/server)
  src/routes/          thin: load/action/endpoint → application use-cases
  src/lib/server/      auth, db, env, application (use-cases), Drizzle schema
  src/lib/ui/          presentational components
  src/service-worker/  caches shell/assets only, never private data
  scripts/             thin CLI wrappers over application use-cases
  drizzle/             committed, hand-written, reviewed SQL migrations
  static/              PWA icons + manifest
apps/native/           Tauri 2 shell (workspace @musang/native)
apps/cli/              `musang` CLI: account status, local daemon lifecycle,
                       bridge, gateway, MCP launcher (workspace @musang/cli)
apps/mcp/              MCP server stdio + Streamable HTTP loopback,
                       status + bridge tools (workspace @musang/mcp)
apps/gateway/          LLM gateway loopback PAYG (workspace @musang/gateway)
  src-tauri/           Rust core, identifier dev.sandiko.musang
  shell/               static instance-picker page bundled into native builds
packages/core/         pure domain (@musang/core): quota, pairing,
                       persona/presence, mailbox contracts
packages/brand/        brand assets + design tokens (@musang/brand, one source)
deploy/                Dockerfile, compose, Caddyfile, Litestream, VPS scripts
tools/                 dev/check tooling (preview tunnel, smoke, guard scripts)
config/                knip, dependency-cruiser, gitleaks configs
docs/                  this file + ADRs (operational guides live with their code)
```

Dependency direction is enforced by dependency-cruiser (`bun run check:deps`):
routes and operational scripts → application use-cases → `@musang/core`;
routes/scripts never import the db/schema/env/migrate adapters directly
(the composition root is `application/runtime.ts`; the only narrow
exception is the Better Auth transport handlers under routes), UI
components never import server code, and the core package imports
nothing from `apps/` or any framework;
CLI/MCP/gateway never import `apps/server` — they are HTTP clients of the
daemon's read-only `GET /api/v1/status` surface API (bearer surface
token, no-store, labels instead of full emails). All timestamps are stored as
UTC epoch milliseconds and displayed in Asia/Jakarta.

## Layered surfaces (ADR 0008)

Musang is one core/daemon with many surfaces, never duplicated business
logic per surface ([ADR 0008](adr/0008-arsitektur-berlapis-core-permukaan.md),
accepted 31 December 2026). The core owns the domain — account identity,
quota, persona registry, presence, bridge mailbox/tasks, alerts, audit —
and every surface is a client of it:

- **GUI** web/PWA and Tauri native shell for humans.
- **CLI `musang`** (`start|stop|restart|logs` for the local server
  process via pidfile + log in the user data dir, `daemon status` for
  process status — `musang status` remains account/quota status —
  `accounts|best|health`, bridge `personas|inbox|send`,
  `gateway start|stop|restart|status|logs`, `mcp serve [stdio|http]`)
  as a separate binary for terminal/Termux/desktop/server, talking to
  the same daemon over loopback HTTP. A daemon answering healthz
  without a CLI pidfile (Docker/systemd) is reported as unmanaged and
  never stopped or duplicated by the CLI. An APK does not by itself provide a
  Termux command; an Android daemon lives under foreground-service and
  battery rules, so the always-on daemon belongs on a VPS/computer and
  the APK is its remote control.
- **MCP server** as the control-plane any agent/harness can consume
  (stdio and stateless Streamable HTTP loopback `POST /mcp` behind a
  per-client token, `MUSANG_MCP_HTTP_TOKEN`; non-loopback binds are
  refused and OAuth is still the only remote path): quota status,
  `best_account` as a recommendation, and bridge handoff tools.
  Resources/prompts are not implemented yet (see
  [`hutang-arsitektur.md`](hutang-arsitektur.md)).
- **Agent bridge/mesh** between Muse accounts that each have their own
  identity and persona (name, role, skills, soul/style, memory scope,
  declared capabilities, trust, presence): store-and-forward mailbox
  with lease/ack/idempotency, watch-graph authorization, and messages
  treated as untrusted data. The bridge never wakes an account by magic;
  each account checks in or polls.
- **LLM gateway** as a separate data-plane that serves models to other
  harnesses, using only the user's own pay-as-you-go Meta Model API key.
  Pooling muse.ai/Muse Code subscription credentials or session
  cookies is refused.

Implementation order: MCP read-only + CLI (done) → mailbox bridge
(done, `MUSANG_BRIDGE_TOKEN` separate from the read-only surface
token) → PAYG gateway (done, `apps/gateway`: loopback-only by default,
own Meta Model API key, local harness token, streaming pass-through for
Chat Completions/Messages/models, usage summary without prompt storage,
`musang gateway start|stop|restart|status|logs`) → provider adapters. Tokens are scoped per surface and per
account, HMAC-signed like check-ins, and capability never rises through
a bridge message.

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
[the pairing API summary](README.md#pairing-api--check-in-bertanda-tangan-ringkasan-kontrak) and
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

SQLite tables, mirrored between hand-written migrations in `apps/server/drizzle/` and
the Drizzle schema in `apps/server/src/lib/server/schema.ts`:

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
  [`deploy/README.md`](../deploy/README.md#konfigurasi-env) and [`../SECURITY.md`](../SECURITY.md).

---

# Native apps (Tauri 2), account switching, and agent bridge

> **Status: native shell implemented; switcher/bridge still proposal.**
> Written 31 December 2026 from the sources listed at the end of this
> document (all accessed 31 December 2026), then updated the same day when
> the owner decided the native app must cover desktop **and** mobile:
> [ADR 0005](adr/0005-apk-switcher-agent-bridge.md) was accepted with its
> native part superseded by [ADR 0006](adr/0006-tauri-2-desktop-mobile.md)
> — **Tauri 2 replaced the originally proposed Capacitor shell**. The
> Tauri scaffold (`apps/native/src-tauri/` + `apps/native/shell/` instance
> picker) and the manual-only trial-build workflow exist; how to build per
> platform is in [`apps/native/README.md`](../apps/native/README.md). Account switching and the agent
> bridge below remain a research proposal, not implemented. Nothing
> below changes the security invariants above; where a popular technique
> would break them, this document says so explicitly instead of quietly
> adopting it.

Three requests drive this work:

1. Installable **native apps for Windows, macOS, Linux, Android, and iOS**
   from one codebase (Tauri 2), with manual-only trial-build CI and
   official releases only on explicit owner request.
2. **Switching between Muse accounts** from inside the app.
3. An **agent bridge** so monitored accounts can coordinate and hand tasks to
   each other.

The honest headline: (1) is implemented as a thin instance-picker shell
with real signing/distribution trade-offs (below); (2) is only partially
possible without holding muse.ai sessions, which this project refuses to
do; (3) is fully possible on top of the existing pairing tokens, as long as
it is a mailbox between _profiles_, not a remote control for muse.ai.

## Target architecture

```mermaid
flowchart TB
    subgraph phone["User device (desktop or phone)"]
        APP["Musang native app (Tauri 2 shell)<br/>bundled instance picker (apps/native/shell/)<br/>opens the chosen self-hosted instance<br/>no native bridge for remote origins"]
        PWA["Installed PWA / browser<br/>(same server, Web Push)"]
        CT["Chrome Custom Tab<br/>muse.ai — session owned<br/>by the browser, never by Musang"]
    end
    subgraph server["Self-hosted Musang server (unchanged core)"]
        API["SvelteKit 3 on Bun<br/>web UI + JSON API + bridge API"]
        DB[("SQLite: profiles, check-ins,<br/>alerts, bridge mailbox/tasks")]
        OUT["Outbox sweep: Web Push,<br/>Telegram, email webhook,<br/>optional FCM"]
    end
    subgraph agents["Each Muse account (cooperating, not controlled)"]
        A1["Profile A agent / check-in client<br/>pairing token, HMAC-signed"]
        A2["Profile B agent / check-in client<br/>pairing token, HMAC-signed"]
    end
    APP -->|"HTTPS, instance session"| API
    PWA -->|"HTTPS, cookie session"| API
    APP -.->|"deep link: open profile"| CT
    A1 -->|"check-in + bridge poll/ack"| API
    A2 -->|"check-in + bridge poll/ack"| API
    API --> DB
    API --> OUT
    OUT -.->|"push wake-up (no message body)"| APP
    OUT -.->|"Web Push"| PWA
```

Key properties: the server stays the single source of truth; the native
app is a _client_ of any self-hosted instance (the user types/picks the
server URL once); muse.ai is only ever opened in the browser/Custom Tab;
agents talk to Musang, never to each other directly and never through a
muse.ai session. The bundled picker runs on a local origin with
`core:default` capabilities only and no `remote.urls`, so the remote
instance page gets no IPC/native bridge access (ADR 0006).

## 1. Native app options for a SvelteKit app (decision: Tauri 2)

> The comparison below is the original 31 December 2026 research, kept as
> history. It recommended Capacitor for an Android-only APK; the owner
> then required desktop + mobile from one codebase, which flipped the
> decision to **Tauri 2** (ADR 0006). Read Capacitor mentions below as
> "the replaced option", not the active path.

### The constraint that shapes everything

Musang today is a **server-rendered** SvelteKit app (`adapter-bun`,
`+page.server.ts`, form actions, Better Auth cookie sessions, passkeys bound
to the deployment domain). Neither Capacitor nor Tauri runs a SvelteKit
server inside the app: both ship static files into a WebView, so SSR, server
routes, and form actions do not exist at runtime in the shell. A bundled-shell
APK therefore means a **separate static client build** (adapter-static, SPA
fallback, `ssr = false`) that talks to the self-hosted server over a JSON API
with bearer-token auth — a real refactor, not a wrapper flag. The two options
that avoid that refactor (TWA, PWA) do so by loading the live site in the
browser engine, which caps their native capabilities.

A tempting shortcut — pointing the shell at the remote site so the
existing SSR app loads inside the WebView with full native-bridge access
(the historical Capacitor `server.url` pattern) — is **rejected**: for a
self-hosted app where the "remote origin" is whatever server the user
typed in, that would hand native plugins (secure storage, biometrics) to
an arbitrary server. The implemented Tauri shell therefore bundles only
the instance picker, navigates to the chosen instance, and grants remote
origins **no** IPC access (capabilities are `core:default` for the local
window, with no `remote.urls`). A future bundled static client would talk
to the server over a JSON API instead — that refactor is not done yet.

### Comparison

| Criterion                            | Capacitor (bundled SPA)                                                                                                                                                                         | Tauri 2 mobile                                                                                                   | TWA / Bubblewrap                                                                                                 | PWA only (today)                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| What runs                            | Static SvelteKit client in Android WebView (`https://localhost` origin), API calls to chosen server                                                                                             | Same static client in system WebView, Rust core + Kotlin plugins                                                 | Live site full-screen in Chrome (Custom Tab engine), verified via Digital Asset Links                            | Live site in browser, installable                |
| Works for any self-hosted domain?    | **Yes** — server-URL picker, one APK for all instances                                                                                                                                          | Yes, same model                                                                                                  | **No** — one APK is bound to one domain via `assetlinks.json`; every self-hoster needs their own build/signing   | Yes                                              |
| Refactor cost                        | High: static client target, JSON API surface, bearer auth, CORS                                                                                                                                 | High, same, plus Rust/Kotlin                                                                                     | Near zero                                                                                                        | Zero (done)                                      |
| Bun/Biome purity                     | **Impure**: Capacitor CLI officially requires Node.js 22+ (Capacitor 8); packages still install with Bun and live in `bun.lock`, but the CLI must be treated as a CI-only exception (see below) | Cleanest shell: CLI is a Rust binary (Cargo), frontend builds with Bun; adds Rust + Android NDK + JDK toolchains | Bubblewrap CLI is Node/npm + JDK 17; avoidable by hand-writing the small TWA Gradle project, then no Node at all | Fully pure                                       |
| APK size (estimate, verify in spike) | ~5–15 MB (bridge + plugins + web assets)                                                                                                                                                        | ~3–10 MB (no bundled browser; Rust binary + assets)                                                              | <1–2 MB (thin launcher; content is remote)                                                                       | 0 (no APK)                                       |
| Push                                 | FCM via official `@capacitor/push-notifications` (needs Firebase project — see caveat)                                                                                                          | No official FCM plugin; notification plugin is local-only, FCM is DIY Kotlin                                     | Web Push only (Chrome service worker), as today                                                                  | Web Push only                                    |
| Secure storage / biometrics          | Community plugins (Keystore/Keychain, biometric unlock) — mature ecosystem                                                                                                                      | Community/DIY (stronghold, biometric plugin); more assembly                                                      | None beyond browser storage                                                                                      | None beyond browser storage                      |
| Passkey / WebAuthn                   | Hard: WebView origin is not the RP domain; needs native Credential Manager bridge plugin + `assetlinks.json` on each server domain; password+TOTP first, passkey later                          | Same problem, fewer ready plugins, DIY Kotlin                                                                    | **Works as in Chrome** (page runs on real origin)                                                                | Works as in Chrome                               |
| Deep links / App Links               | Custom scheme always; verified App Links only for domains serving our fingerprint                                                                                                               | Same                                                                                                             | App Links inherent (it is the domain)                                                                            | Manifest/protocol handlers, spotty               |
| Background sync                      | No reliable periodic sync; FCM data message or WorkManager via plugin/DIY                                                                                                                       | Same, DIY                                                                                                        | Browser limits (periodic sync is Chrome/Android-only, best-effort)                                               | Same                                             |
| Opening muse.ai                      | Custom Tab via `@capacitor/browser` (browser owns session)                                                                                                                                      | Custom Tab needs Kotlin plugin                                                                                   | New Custom Tab / browser                                                                                         | Browser tab                                      |
| Signing / distribution               | APK (sideload/GitHub Release) or AAB (Play)                                                                                                                                                     | Same                                                                                                             | AAB/APK, Play-friendly                                                                                           | n/a                                              |
| Maintenance                          | Capacitor major ~yearly, plugin churn, Android target-API yearly                                                                                                                                | Rust/NDK/Gradle version matrix, smaller mobile plugin ecosystem                                                  | Minimal; Chrome does the work                                                                                    | Minimal                                          |
| iOS later                            | Same shell, needs Mac/Xcode + Apple account                                                                                                                                                     | Same shell, same Apple cost                                                                                      | No (Android only)                                                                                                | Already works (Web Push iOS 16.4+ installed PWA) |

### Native capability notes

- **Push: FCM vs Web Push.** FCM is more reliable than Web Push on Android
  (delivered by the OS, survives browser-process kills and aggressive OEM
  battery optimizers; Web Push depends on the browser's service worker and
  subscriptions silently expire). But FCM has a structural problem for a
  self-hosted OSS app: `google-services.json` baked into the official APK
  ties it to the maintainer's Firebase project, and a self-hosted server
  cannot send to that project without the maintainer's service-account
  credential — which must never be shared. So FCM only works for (a) the
  maintainer's own hosted instance, (b) self-hosters who build their own APK
  with their own Firebase project, or (c) a maintainer-run push relay (new
  central infrastructure, new trust/privacy surface — not recommended).
  **Web Push (VAPID) stays the primary, self-host-friendly channel**; FCM is
  an optional enhancement, and push payloads must never contain bridge
  message bodies — only "you have mail, open the app".
- **Secure storage / biometrics.** A future bundled client would store
  exactly one secret: the
  Musang bearer session token. It belongs in Android Keystore-backed storage
  (OS keychain/keystore via a Tauri plugin), optionally gated by
  biometric unlock. Biometrics are a local unlock convenience, not server
  authentication. Plain localStorage/preferences are not secure storage.
- **Passkeys.** Android WebView WebAuthn is off by default and, when enabled
  via AndroidX WebKit `setWebAuthenticationSupport`, only covers RP domains
  linked to the app via Digital Asset Links; the robust path is a native
  Credential Manager bridge plugin (community plugins exist, e.g. Capgo's
  passkey shim) plus each server serving `/.well-known/assetlinks.json` with
  the official app's signing fingerprint. That is doable but is its own
  project. The native shell signs in on the instance itself (password +
  TOTP, passkey where the WebView/browser supports it); native passkey
  support is a later, separately-approved step. Custom Tabs/Auth Tab, by contrast, get full
  browser WebAuthn — one more reason muse.ai itself is opened there, never
  in the app WebView.
- **Auth for a future static client.** Better Auth's `bearer` plugin turns
  the session into an `Authorization: Bearer` token for cookie-less
  clients; the server would need to trust the Tauri local origins
  (`tauri://localhost`, `http://tauri.localhost`), allow CORS for them,
  and expose the `set-auth-token` header. The web UI keeps cookie
  sessions; both would coexist. Today's shell needs none of this — it
  opens the instance and uses its normal cookie session.
- **Background work.** Neither shell gives trustworthy periodic background
  execution for a quota watcher; design for foreground polling + push
  wake-up + server-side sweep (which already exists), not for a phone-side
  cron.

### Signing and distribution

Current state: trial builds only — unsigned/ad-hoc artifacts from the
manual-only workflow, no official download yet. Per-platform unsigned
limits and the reserved signing secrets are in
[`apps/native/README.md`](../apps/native/README.md). The Android distribution notes
below apply when the owner approves an official release.

- **GitHub Release sideload (recommended first):** signed APK attached to a
  manually-created release, SHA-256 checksums published, users enable
  install-from-unknown-sources once. No store review, no $25 account, works
  for every self-hoster, update = download new APK (or in-app update check
  that links to the release; never silent install).
- **Google Play (later, optional):** AAB with Play App Signing (Google holds
  the app signing key; we hold the upload key), target API 36 or higher for
  new apps/updates since 31 August 2026, data-safety form, privacy policy,
  and — for a new personal developer account — a closed test with at least
  12 testers for 14 days before production. A Play listing also creates an
  expectation of support for people who have no server to connect to; the
  listing must say "requires your own Musang server" up front. Note the
  Play-signing fingerprint differs from the sideload fingerprint, so
  `assetlinks.json` (passkeys/App Links) must list both.
- The signing keystore is a **release-critical secret**: losing it means
  sideload users cannot update in place. Back it up offline; CI gets it only
  as a base64 GitHub Secret (see §5).

### Recommendation (superseded by ADR 0006)

**Decision: Tauri 2 for desktop + mobile.** The original research
recommended a Capacitor bundled static client for an Android-only APK
(mature plugins, one APK for any self-hosted instance) and said "Tauri 2:
not now — revisit if a desktop app ever becomes a goal, where Tauri's
calculus flips." The owner made desktop a goal the same day
(Windows/macOS/Linux native, AppImage for Arch/Debian/Ubuntu, plus
Android/iOS), so the calculus flipped: Capacitor has no desktop path,
while Tauri 2 covers all five platforms from one Rust core, its CLI is a
Rust binary run via Bun (the Node.js exception Capacitor required
disappears), and anyone can trial-build and contribute per platform. The
accepted costs are the Rust + NDK/Gradle + Xcode maintenance matrix and
DIY native plugins (FCM, passkey bridge, secure storage) — see ADR 0006
and [`apps/native/README.md`](../apps/native/README.md).

What shipped first is deliberately thin: a bundled instance-picker shell
(`apps/native/shell/` as `frontendDist`) that opens the user's own instance,
with no native bridge exposed to remote origins. The heavier static
client + JSON API + bearer-auth refactor from the original proposal
remains future work, gated on the switcher/bridge phases below.

**Fallback / interim: the PWA** (and optionally a TWA for a single
domain). The PWA already works everywhere with passkey + Web Push; its
ceiling is structural — no native features, no store presence.

## 2. Switching Muse accounts: what is real, what is not

### The hard boundary

muse.ai offers **no public API** for account quota, session control, or
messaging that this project can use. (Meta publishes connector/model APIs
for other surfaces; none of them expose a muse.ai account's weekly quota or
let a third-party app act as that account.) Everything a switcher can do is
therefore one of: manage _our own_ profile context, open muse.ai somewhere,
or hold the account's web session ourselves.

This project refuses the third: **no muse.ai password or session cookie is
accepted, stored, or transmitted** (ADR 0002) — not on the server, and, by
the same principle, not harvested or exported by the app. Reasons, in order:
a stored session cookie is a bearer credential for the whole Meta-linked
account (whoever copies it _is_ the account); Meta's terms prohibit
accessing its products by automated means without prior permission and
prohibit bulk/automated account creation, so automation built on held
sessions puts the user's accounts — all 24 of them — at suspension risk;
and a self-hosted OSS tool that accumulates other people's session cookies
is a breach waiting to happen. This is a product invariant, not a missing
feature. It can only be revisited by an explicit owner decision to change
the project's identity, with the risks above stated in the release notes.

### The layered model we can build

| Layer                              | What the user experiences                                                                                                                                 | How it works                                                                                                                                                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) Profile switcher inside Musang | Tap a profile → dashboard, alerts, bridge inbox, and actions re-scope to that account; "active profile" is always visible; best-quota / ready-now sorting | Pure Musang state (`monitored_profiles` + per-profile access). No muse.ai session involved.                                                                                                                             |
| (b) Pairing token per account      | Each account reports quota/status and (later) bridge presence by itself                                                                                   | Existing HMAC-signed check-in; token scoped, revocable, hash-only at rest.                                                                                                                                              |
| (c) Open in muse.ai                | "Open Muse" on a profile deep-links to muse.ai in a Chrome Custom Tab (native app) or browser tab (PWA)                                                   | The browser owns whichever muse.ai login it has. Musang never sees it. If the browser is logged into a different account, Musang must say so honestly ("browser session may differ") instead of pretending it switched. |
| (d) Quota check-in per account     | Fresh quota/reset/presence per profile without opening muse.ai                                                                                            | Whoever/whatever cooperates on that account's side (the agent itself, a script, manual entry) posts a signed check-in. Data is only as fresh as the last check-in; staleness is displayed, never hidden.                |
| (e) Bridge mailbox                 | Profiles message/hand off to each other inside Musang                                                                                                     | §3. Coordination happens in Musang, execution happens wherever each account's agent runs.                                                                                                                               |

### What cannot be done (without an official API or holding sessions)

- **Switch the muse.ai login itself from inside Musang.** There is no API
  to swap the browser's muse.ai session, and Musang will not inject cookies
  to fake one.
- **Read quota automatically with zero cooperation from the account side.**
  No public quota endpoint exists; scraping the usage page with a held
  session is exactly the refused technique.
- **Send a message _as_ another Muse account**, approve its cards, or drive
  its chat. That is session-holding automation.
- **Guarantee the Custom Tab shows the profile you tapped.** The browser
  session is the browser's. Musang can label, warn, and link — not control.

### How comparable tools switch, and the trade-off

The multi-account Muse tools that exist today all take the session-holding
road, competently: **muse-switcher** (native macOS/Windows/Android) gives
each account an isolated OS-level WebView container
(`WKWebsiteDataStore` / WebView2 profile / Android profile), supports cookie
import, per-account proxies, quota handoff and group chat; **MuseMux**
(Electron) gives each account a Chromium partition and exposes an
OpenAI-compatible gateway + MCP server over the pooled sessions;
**MultiMuse / muse-multi** keep each account signed in side-by-side in
isolated WebViews; **Ruang Muse** (Android) runs each account in a separate
AndroidX WebKit WebView profile, reads quota passively from the account's
own usage panel, and can broadcast a message into several accounts' chats.
AndroidX WebKit multi-profile (`ProfileStore`) is the enabling primitive on
Android: per-profile cookie manager, storage, and service workers.

That UX — true one-tap switching into a live muse.ai chat — is genuinely
better than layer (c). Its costs are the mirror image: the app becomes a
vault of live session cookies for every account (device theft, backup
extraction, or a malicious update compromises all of them at once);
quota reading/broadcast/auto-approve features are automation against
muse.ai's UI, exposed to Meta's automated-access terms and to UI changes;
and several tools add per-account proxies / pool rotation, patterns
platforms treat as limit evasion. Musang's bet is the opposite corner:
**worse switching, zero credential custody, self-hosted mutual watch +
bridge** — the accounts cooperate through signed check-ins and a mailbox
instead of being driven. The docs and store listing must sell exactly that,
never imply session switching we do not do.

## 3. Agent bridge: mailbox and task handoff between profiles

### Design principles

1. **Profiles are the principals.** A bridge identity is a monitored
   profile, authenticated by its own pairing token — extended with new
   scopes (`bridge:read`, `bridge:write`, `tasks:write`), issued separately
   from the existing `checkin:write` token so old tokens gain no new power
   silently. Same HMAC scheme as check-ins: timestamp window, nonce
   anti-replay, idempotency key, Valibot-validated versioned payloads.
2. **Store-and-forward, never live-driving.** The server is a mailbox.
   Recipients poll (foreground app, agent loop, or push-woken) and ack.
   Nothing in the bridge can make another account's Muse do anything; it
   delivers a message/task that the receiving side — human or agent —
   chooses to act on.
3. **Authorization follows the watch graph.** A profile may message only
   profiles it is linked to (`watch_links` / `profile_access`), unless an
   admin enables instance-wide messaging. Every send is audit-logged.
4. **Messages are untrusted data.** A bridge message is input from another
   agent: it must be labelled with provenance in any UI/agent context,
   never auto-executed, and consequential actions (sending mail, spending,
   deleting) require the receiving human's approval. This is the prompt-
   injection boundary; treat bridge content like email from a colleague,
   not like a system instruction.
5. **Small and boring.** Text + structured JSON payload, size caps
   (e.g. 32 KB body), TTL/expiry, rate limits per profile, no binary
   attachments in v1 (link to artifacts instead).

### Concepts

- **Mailbox / outbox per profile:** `bridge_messages` rows addressed
  sender → recipient, grouped by `thread_id`, kind `message` | `task` |
  `system`. Delivery state per message: `queued → delivered (polled) →
  acked → read`, with `expires_at`. At-least-once delivery + idempotency
  (`client_msg_id` unique per sender) = effectively-once processing.
- **Presence / heartbeat:** `profile_presence` updated by check-in and by
  bridge polls (`last_seen_at`, coarse `status`: `siap`/`sibuk`/`tidur`/
  unknown, optional `current_task` label). Presence is derived and
  expires: no heartbeat within the window ⇒ shown as stale, never as
  "online". This reuses check-in freshness instead of inventing a socket.
- **Task handoff:** a `bridge_tasks` row is a message with a lifecycle:
  `submitted → accepted → working → (input_required ⇄ working) →
  completed | failed | cancelled | expired`. The assignee reports progress
  and a result (text/JSON artifact reference); the requester can cancel;
  both sides see the same state machine. Deadlines are advisory; expiry is
  enforced by the sweep.
- **Queue, ack, idempotency:** polling claims messages with a lease
  (`claimed_until`) so two pollers for one profile do not double-process;
  explicit `ack` advances state; retries with the same idempotency key
  return the original row. The existing alert outbox (dedupe keys, claim
  tokens, backoff) is the proven pattern to copy.

### Proposed data model (new tables only)

```text
profile_presence   profile_id PK, status, current_task, last_seen_at,
                   capabilities_json (declared skills, free-form, v1)
bridge_messages    id, thread_id, sender_profile_id, recipient_profile_id,
                   kind, body, payload_json, client_msg_id (unique per
                   sender), state, claimed_until, created_at, delivered_at,
                   acked_at, read_at, expires_at
bridge_tasks       id, message_id FK, requester_profile_id,
                   assignee_profile_id, title, brief, state, result_json,
                   deadline_at, created_at, updated_at
bridge_task_events id, task_id FK, actor_profile_id, from_state, to_state,
                   note, created_at
device_tokens      id, user_id, platform (fcm), token_hash, created_at,
                   last_seen_at        -- only if/when FCM is approved
```

Pairing tokens gain a `scopes` column (existing tokens default to
`checkin:write` only). Migrations are hand-written SQL per ADR 0003.

### Proposed API (all HMAC-signed like `/api/checkin`, unless noted)

```http
POST /api/bridge/heartbeat            presence + optional status/capabilities
POST /api/bridge/messages             send to a linked profile (idempotent)
GET  /api/bridge/inbox?cursor=…       poll + claim undelivered messages
POST /api/bridge/messages/:id/ack     ack / mark read
POST /api/bridge/tasks                create handoff task for a profile
GET  /api/bridge/tasks?role=assignee  list tasks (requester|assignee)
POST /api/bridge/tasks/:id/transition accept|working|input_required|
                                      completed|failed|cancelled (+result)
GET  /api/bridge/profiles             linked profiles + presence + quota state
```

The web/native UI uses the same use-cases through session auth (humans can read
and send as the profiles they have access to); the signed API is for agents.
Valibot schemas version every payload (`"version": 1`).

### Sequence: task handoff

```mermaid
sequenceDiagram
    participant A as Profile A agent
    participant S as Musang server
    participant B as Profile B agent
    participant H as Human (native/PWA)
    A->>S: POST /api/bridge/tasks (signed, idempotency-key)
    S-->>A: 201 task=submitted
    S->>H: push wake-up "task for B" (no body)
    B->>S: GET /api/bridge/inbox (poll, claim lease)
    S-->>B: task message (delivered)
    B->>S: POST tasks/:id/transition accepted → working
    B->>S: POST tasks/:id/transition input_required (question)
    S->>H: push wake-up
    A->>S: POST /api/bridge/messages (answer, same thread)
    B->>S: GET inbox → ack
    B->>S: POST tasks/:id/transition completed (+result)
    A->>S: GET inbox → ack (result)
    Note over A,B: Either side may cancel; sweep expires stale tasks.<br/>No step drives muse.ai — B's agent acts in its own account.
```

### Security and threat model

- **Transport:** HTTPS only (Caddy), HMAC signatures with 5-minute window +
  nonce store, timing-safe compare — identical to check-ins. Bearer session
  for humans; pairing tokens for agents; the two never substitute.
- **At rest:** message bodies sit in the same SQLite file as everything
  else, backed up by Litestream. That means the server operator can read
  bridge mail. Say so in the docs. Optional later phase: end-to-end
  encryption with per-profile X25519 keys (server stores ciphertext;
  HMAC still authenticates) — deliberately not v1, because key management
  for 24 profiles is its own UX project and the operator is usually the
  account owner in self-hosted deployments.
- **Abuse:** per-profile rate limits and mailbox caps; watch-graph
  authorization; audit log on send/transition; token revocation kills a
  profile's bridge access instantly; payload size caps; no HTML rendering
  of message bodies (plain text / structured fields only).
- **Compromised profile token:** attacker can read/send that profile's
  bridge mail and fake its quota — bad, bounded, revocable, and still not a
  muse.ai session. This bound is the whole point of the design.
- **Prompt injection:** bridge content is untrusted (principle 4). The API
  returns provenance (`sender_profile_id`, thread, timestamps) with every
  message so receiving agents/UIs can label it.

### Relation to MCP and A2A (inspiration, not compatibility)

MCP connects one agent to tools/resources/prompts; A2A (Agent2Agent)
connects opaque agents to each other via Agent Cards, messages with parts,
tasks with lifecycles, and artifacts. The bridge deliberately borrows A2A's
_shape_ — declared capabilities (`capabilities_json` ≈ a minimal Agent
Card), message vs task vs result-artifact separation, and the
submitted→working→input_required→completed lifecycle — because it is the
right shape for handoff. It does **not** claim A2A or MCP compatibility:
no Agent Card endpoint, no JSON-RPC binding, no MCP server in v1. If demand
appears, the clean growth path is an MCP server _in front of_ the bridge
(tools: `musang_inbox`, `musang_send`, `musang_handoff`) so any MCP-capable
agent can use its mailbox, and only then an A2A binding. Naming must never
imply Meta/MCP/A2A endorsement.

## 4. Capability matrix

| Capability                                              | Verdict        | Condition / note                                                                                                  |
| ------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------- |
| Native apps (Win/macOS/Linux/Android/iOS), any instance | ✅ Yes         | Tauri 2 instance-picker shell (ADR 0006); trial builds manual-only                                                |
| Quick APK for maintainer's domain only                  | ✅ Yes         | TWA, days of work, no native features                                                                             |
| Dashboard/alerts/mutual watch in native app             | ✅ Yes         | Shell opens the instance; bundled static client + JSON API is future work                                         |
| Web Push alerts                                         | ✅ Yes         | Already shipped; primary channel                                                                                  |
| FCM push                                                | ⚠️ Conditional | Own Firebase project per build/instance, or maintainer instance only; never share service-account credential      |
| Biometric unlock, Keystore token storage                | ⚠️ Conditional | Tauri plugins / DIY; shell-only exposure, never remote origins                                                    |
| Passkey sign-in inside native app                       | ⚠️ Conditional | Native Credential Manager bridge + `assetlinks.json` per server domain; later phase                               |
| Passkey sign-in in PWA/TWA/browser                      | ✅ Yes         | Already shipped                                                                                                   |
| Profile switcher (Musang context)                       | ✅ Yes         | Phase B; sorting, active profile, per-profile inbox                                                               |
| Open muse.ai for a profile                              | ⚠️ Conditional | Custom Tab; browser owns the login, may differ from tapped profile — UI must disclose                             |
| Switch muse.ai login inside the app                     | ❌ No          | Would require holding/injecting session cookies — refused (ADR 0002)                                              |
| Automatic quota reading, zero cooperation               | ❌ No          | No public quota API; scraping needs a held session                                                                |
| Quota/presence via signed check-in                      | ✅ Yes         | Already shipped; freshness shown honestly                                                                         |
| Bridge mailbox between profiles                         | ✅ Yes         | Phase C; HMAC pairing tokens, watch-graph authz                                                                   |
| Task handoff with lifecycle + ack                       | ✅ Yes         | Phase D                                                                                                           |
| Send message _as_ another Muse account / drive its chat | ❌ No          | Session-holding automation; ToS + custody risk                                                                    |
| MCP/A2A compatibility claim                             | ❌ No (v1)     | A2A-shaped design; MCP front-end is a possible later phase                                                        |
| iOS app                                                 | ⚠️ Conditional | Tauri 2 shell; trial build unsigned, distribution needs Apple account + review                                    |
| Play Store listing                                      | ⚠️ Conditional | $25, AAB, target API 36+, 12-tester/14-day closed test for new personal accounts, "bring your own server" listing |

## 5. Manual-only trial builds and releases

Native build automation is **manual by owner decree**: bundles are built
only when the owner explicitly asks, never per commit, push, or tag. The
existing CI workflow (quality gates on push/PR) is untouched and must
never gain a native build or release job.

Implemented: `.github/workflows/trial-build.yml` (see
[`apps/native/README.md`](../apps/native/README.md) for the full guide):

- **Trigger: `workflow_dispatch` only.** No `push`, no `tags`, no
  schedule. Inputs: `platform` (`all` | `desktop` | `android` | `ios`)
  and an optional free-text `label`.
- **Matrix:** Windows NSIS+MSI; macOS universal `.app`+DMG (ad-hoc
  signed); Linux AppImage+deb+rpm; Android debug APK + unsigned release
  APK/AAB; iOS simulator (debug) + device (unsigned) `.app`. Each job:
  checkout → Bun (frozen lockfile) → Rust stable → `bun x --bun tauri …` from `apps/native/`
  (mobile projects regenerated via `tauri android/ios init --ci`, since
  `apps/native/src-tauri/gen/` is not committed).
- **Artifacts only:** `permissions: contents: read`, workflow artifacts
  retained 14 days, **no tag, no GitHub Release, no store publish**, and
  no signing secrets are read.
- **Official releases** (signed, tag + GitHub Release and/or stores) are a
  separate, explicit owner decision. Reserved signing-secret names and
  the per-platform limits of unsigned builds are documented in
  `apps/native/README.md`. The application identifier `dev.sandiko.musang` is
  permanent.

## 6. Roadmap

| Phase                           | Scope                                                                                                                                                                                                                                                                                                                                                                   | Exit criteria                                                                                                                                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A — Native shell (done)**     | Tauri 2 shell for Windows/macOS/Linux/Android/iOS with bundled instance picker (`apps/native/shell/`), `core:default`-only capabilities, permanent identifier `dev.sandiko.musang`, and manual-only trial-build workflow (artifacts, no release). Future within A: static client target + JSON API + bearer auth, Keystore token + biometric unlock, Custom Tab opener. | Trial artifacts build for all five platforms from one manual run; shell connects to a self-hosted instance; no Node anywhere in repo tooling; `bun.lock` still sole lockfile. Official signed release only on explicit owner request. |
| **B — Switcher UX**             | Active-profile context across dashboard/inbox/actions; best-quota/ready sorting; per-profile "open Muse" with honest session disclosure; presence/staleness polish.                                                                                                                                                                                                     | Switching profiles is one tap and every screen is unambiguous about which account it shows; no copy implies muse.ai session switching.                                                                                                |
| **C — Bridge mailbox**          | Token scopes; presence/heartbeat; messages + inbox poll/claim/ack; watch-graph authorization; audit; UI inbox per profile; rate limits/TTL sweep.                                                                                                                                                                                                                       | Two profiles exchange signed messages end-to-end; replay/idempotency tests pass; revoked token loses access immediately.                                                                                                              |
| **D — Task handoff**            | Task lifecycle + events; result artifacts (text/JSON); deadlines/expiry; push wake-ups; human approval gates in UI.                                                                                                                                                                                                                                                     | A delegates to B, B asks input, completes, A acks result — with full audit trail and no muse.ai automation.                                                                                                                           |
| Later (each needs own approval) | Native passkeys; FCM; Play/App Store listing; official signed releases; bridge E2EE; MCP front-end for the bridge.                                                                                                                                                                                                                                                      | Per-item ADR.                                                                                                                                                                                                                         |

## 7. Risks

- **Static-client refactor forks the UI.** Mitigation: shared components and
  domain layer; API-first use-cases; the web SSR app remains primary until
  the client reaches parity. Budget this as the largest Phase A cost.
- **Rust/mobile toolchain matrix** (Rust + NDK/Gradle for Android, Xcode
  for iOS) is the heaviest maintenance load. Mitigation: thin shell, no
  committed `gen/` projects (regenerated in CI), pinned Tauri CLI, and
  trial builds that exercise every platform before any release decision.
  The clean Bun/Biome convention is intact — Tauri needs no Node.js.
- **Plugin gaps/abandonment** (FCM, secure storage, biometrics, passkey
  are community or DIY in Tauri mobile). Mitigation: thin internal
  abstraction over each plugin; prefer official plugins; pin versions;
  the app must degrade (password sign-in, no biometric) if a plugin dies.
- **Expectation gap on switching.** Users comparing with session-holding
  switchers will ask why Musang cannot "really switch". Mitigation: honest
  copy everywhere; compete on custody-free mutual watch + bridge.
- **Bridge as injection/abuse channel.** Mitigation: §3 principles 3–4,
  rate limits, audit, plain-text rendering, human approval for consequential
  actions.
- **Keystore loss / Play policy churn** (target API rises yearly).
  Mitigation: offline keystore backup, calendar reminder for target-API
  bumps, sideload channel independent of Play.
- **Meta platform change.** Check-in data depends on account-side
  cooperation; if Meta ships an official quota/account API, adopt it and
  delete workarounds. Nothing here scrapes muse.ai, so UI changes there do
  not break Musang.

## 8. Decisions: made and still open

Made by the owner on 31 December 2026:

1. **Native shell: Tauri 2** (desktop + mobile), replacing the proposed
   Capacitor APK — ADR 0006. No Node.js exception anywhere.
2. **App identity:** identifier `dev.sandiko.musang`, permanent. Trial
   builds are manual-only artifacts; official releases only on explicit
   owner request.
3. **Session-holding switcher stays refused** (ADR 0002/0005). Reversing
   this changes the project's identity and risk profile and needs its
   own ADR.

Still open (each needs owner approval):

4. **Distribution:** GitHub Release sideload first (recommended) vs Play
   Store / App Store now (fees, closed-test rule, listing/support burden).
5. **FCM:** create a Firebase project for the official build (push then
   works only for maintainer instance / own builds), or stay Web-Push-only.
6. **Native passkeys** early (extra plugin + assetlinks work) or
   password+TOTP first (recommended).
7. **Bridge authorization default:** watch-graph only (recommended) vs
   instance-wide messaging.
8. **Bridge E2EE** later vs operator-readable mailbox (documented) for v1.

## Sources (accessed 31 December 2026)

- Tauri 2 documentation (prerequisites, distribution, mobile):
  https://v2.tauri.app/
- Historical (Capacitor research, superseded by ADR 0006) — Capacitor
  environment setup (Node.js 22+, Android Studio/JDK):
  https://capacitorjs.com/docs/v8/getting-started/environment-setup
- Capacitor auth in WebView / passkey plugin / Custom Tabs guidance:
  https://capgo.app/blog/how-to-add-authentication-to-a-capacitor-app/
- Better Auth in Capacitor (bearer plugin, trusted origins, Keystore):
  https://capgo.app/blog/how-to-use-better-auth-in-capacitor-apps/
- Capacitor `server.url` not intended for production (maintainer):
  https://github.com/ionic-team/capacitor/discussions/5183
- Android passkey implementation choices (Credential Manager / Auth Tab /
  WebView): https://developer.android.com/identity/passkeys/architecture
- WebAuthn in Android WebView (AndroidX WebKit 1.12+, opt-in, asset links):
  https://3a187805.passkeys-dev.pages.dev/docs/reference/android/
- Tauri 2 mobile state, plugins, APK size context:
  https://www.qal.to/phone-install-paths and
  https://cloudparts.dev/technologies/tauri/
- SvelteKit static SPA constraints for native shells (no SSR/server
  routes): https://skillmd.com/skills/0tomi/sveltekit-tauri and
  https://github.com/tougenrip/multi-platform
- TWA/Bubblewrap requirements (Node, JDK, assetlinks, Play signing,
  12-tester rule): https://appranker.net/blog/publish-pwa-google-play and
  https://tommydev.web.app/blog/pwa-to-google-play-twa
- Google Play target API 36 requirement from 31 August 2026:
  https://support.google.com/googleplay/android-developer/answer/11926878?hl=en-GB
- Web Push vs FCM reliability: https://apkservice.mobi/native-android-push-vs-web-push/
  and https://delliux.com/push-notification-architecture/
- Android App Links / Digital Asset Links verification:
  https://mas.owasp.org/MASTG-BEST-0070/
- Muse Supplemental Terms of Service (effective 22 December 2026):
  https://muse.ai/terms?locale=en_GB
- Muse Connector Policies: https://platform.muse.ai/policies
- Automated-access terms analysis: https://www.reviewramble.com/github-repos/muse4ai
- muse-switcher (isolated containers, cookie import, proxies, group chat):
  https://github.com/lucaisgrowing/muse-switcher
- MuseMux (Chromium partitions, API gateway, MCP server):
  https://github.com/kenxyzt/musemux
- MultiMuse (side-by-side isolated accounts): https://github.com/aliarabbasi5155/multimuse
- Ruang Muse (AndroidX WebView profiles, passive quota, broadcast):
  https://github.com/yonschpnks/ruang-muse
- AndroidX WebKit multi-profile (`ProfileStore`) behaviour:
  https://github.com/aglose/apksim/issues/1524
- A2A protocol shape (Agent Card, tasks, messages, artifacts):
  https://agentplatformbrief.com/guides/a2a-protocol
- MCP shape (tools/resources/prompts, transports):
  https://apiguide.dev/specifications/model-context-protocol
- Manual Android release signing in GitHub Actions (workflow_dispatch,
  base64 keystore secrets): https://appforshare.io/blog/github-actions-android-build-google-play
