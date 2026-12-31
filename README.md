<p align="center">
	<img
		src="packages/brand/assets/banner.png"
		alt="Musang Online — a friendly dashboard that watches over your Muse accounts"
		width="100%"
	>
</p>

<p align="center">
	<img src="packages/brand/assets/logo.svg" alt="Musang Online logo" width="96">
</p>

<h1 align="center">Musang Online — Muse you musti liat, Muse watcher</h1>

<p align="center">
	<strong
		>Multi-account Muse quota watch: one calm, mobile-first dashboard for all<br>
		your Meta Muse (muse.ai) accounts — weekly usage, additional tokens,<br>
		reset countdowns, and mutual alerts, without ever handing over a password.</strong
	>
</p>

<p align="center">
	<a href="https://github.com/sandikodev/musang/actions/workflows/ci.yml"
		><img
			src="https://github.com/sandikodev/musang/actions/workflows/ci.yml/badge.svg"
			alt="CI status"
		></a
	>
	<a href="LICENSE"
		><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a
	>
	<a href="https://bun.sh"
		><img src="https://img.shields.io/badge/runtime-Bun%201.4.4-f9f1e1.svg" alt="Bun 1.4.4"></a
	>
	<a href="https://svelte.dev"
		><img
			src="https://img.shields.io/badge/SvelteKit-3%20%2B%20Svelte%205-ff3e00.svg"
			alt="SvelteKit 3 + Svelte 5"
		></a
	>
	<a href="README.id.md"
		><img
			src="https://img.shields.io/badge/docs-English%20%7C%20Bahasa%20Indonesia-green.svg"
			alt="Documentation in English and Indonesian"
		></a
	>
</p>

<p align="center">
	<img
		src="packages/brand/assets/demo.gif"
		alt="Short demo of the Musang Online dashboard"
		width="720"
	>
</p>

> 🦝 **Why “Musang”?** A _musang_ is a civet — Indonesia’s wide-eyed night
> watchman, awake while everyone else sleeps. The name is a pun:
> **“Muse you musti liat”** (_musti liat_ ≈ “you really have to look” in
> colloquial Indonesian) — because a Muse you don’t look at is a Muse whose
> quota quietly runs dry. So the civet stays online and watches every Muse
> for you: a proper **Muse watcher**. Born in Indonesia; interface currently
> in Bahasa Indonesia, documentation English-first with a full
> [Bahasa Indonesia version](README.id.md) alongside.

## Cek kuota & sisa token Muse (check Muse quota & remaining tokens)

Looking for a self-hosted **Muse quota tracker** — weekly usage %,
additional tokens, reset countdowns, and alerts across **multiple Muse
accounts**? That is exactly what Musang Online does, without storing any
Muse password or session cookie.

## Why this exists

If you juggle several Muse accounts — a personal one, a work one, one per
project or per team member — the questions are always the same: _Which account
still has quota? When does it reset? Who is busy, who is free, and whose data
has gone stale?_ Checking each account one by one, on a phone, is nobody's
idea of fun.

Musang Online puts every account on one screen, sorted by readiness, and
lets the accounts watch each other: when one account's quota runs low, goes
critical, or stops reporting, the people who need to know get alerted. And it
does all of this **without ever asking for, receiving, or storing a muse.ai
password or session cookie** — each account reports in with its own signed,
revocable pairing token.

## Screenshot

<p align="center">
	<img
		src="packages/brand/assets/screenshot-dashboard.png"
		alt="Musang Online dashboard on mobile"
		width="420"
	>
</p>

## Features

- 🖥️ **Native apps for every platform** — one Tauri 2 shell for Windows,
  macOS, Linux (AppImage/deb/rpm), Android, and iOS: enter your instance
  URL once and the app opens your self-hosted dashboard. Trial builds are
  manual-only; see [Native apps](#native-apps-tauri-2--trial-builds).
- 📱 **Mobile-first PWA dashboard** — every monitored profile on one screen,
  sorted by readiness, with quota state at a glance: safe, running low
  (≥ 80% used), critical (≥ 95%), or stale (no report for 24 hours).
- 👀 **Mutual monitoring** — profiles can watch each other; alerts fire for
  low quota, critical quota, and stale data, with per-profile access control.
- 🔐 **Invite-only sign-in** — no public registration. The first admin is
  created once at `/setup`; everyone else joins through a single-use,
  24-hour invitation. Passwords (minimum 12 characters), **passkeys**, and
  **TOTP two-factor** (QR code, backup codes) via Better Auth.
- 🤝 **Password-free pairing** — each profile gets a scoped `checkin:write`
  token. Check-ins are HMAC-SHA256-signed with a timestamp, anti-replay
  nonce, and idempotency key. Tokens can be revoked or rotated per profile.
  See the [pairing API](docs/README.md#pairing-api--check-in-bertanda-tangan-ringkasan-kontrak).
- 🛠️ **Admin console** (`/admin`) — add accounts by pasting a list of email
  addresses, issue/revoke invitations, manage pairing tokens and per-profile
  access, read the audit log, and see alert-channel, outbox, and backup
  status. Role checks are enforced on the server.
- 🔔 **Alerts that actually arrive** — Web Push per device (hand-rolled
  WebCrypto implementation, RFC 8291/8292 — no Node libraries), with
  optional Telegram and email-webhook fallbacks. Delivery goes through an
  outbox with dedupe keys and retry backoff; dead subscriptions are cleaned
  up automatically.
- 🗄️ **One small SQLite file** — Drizzle ORM over `bun:sqlite` in WAL mode.
  Continuous backup to S3/R2 with Litestream, restore drills included.
- 🐳 **Boring, safe production** — Docker Compose with Caddy (automatic
  HTTPS) in front; the app container has no public port, runs read-only as a
  non-root user with all capabilities dropped, and every third-party image
  is pinned by tag **and** digest.
- 🧹 **One tool per job** — Bun is the only runtime, package manager, script
  runner, and test runner; Biome is the only formatter/linter. No Node.js,
  npm, yarn, pnpm, TSX/JSX, React, ESLint, or Prettier anywhere in the repo —
  enforced by a guard script (`bun run check:forbidden`) and CI.

## Quickstart — local, with Bun

You need exactly one thing installed: [Bun](https://bun.sh) 1.4.4
(`packageManager` in `package.json`, `mise.toml`).

```sh
git clone https://github.com/sandikodev/musang.git
cd musang
bun install --frozen-lockfile
cp apps/server/.env.example .env
```

Now edit `.env` for local use. Set `BETTER_AUTH_URL=http://localhost:3000`
and `DATABASE_PATH=./data/app.db`, and fill the three required secrets
(`BETTER_AUTH_SECRET` and `PAIRING_MASTER_SECRET`, at least 32 characters;
`SETUP_TOKEN`, at least 16) with strong random values, for example:

```sh
bun -e "console.log(crypto.randomUUID() + crypto.randomUUID())"
```

Then migrate, build, and run:

```sh
bun run db:migrate
bun run --bun build
bun run start          # http://127.0.0.1:3000
```

Open <http://127.0.0.1:3000/setup> and create the first admin with your
`SETUP_TOKEN`. After that, public registration is closed forever — new users
only arrive by invitation (see below).

For development instead: `bun run dev`.

> **Just want a peek from your phone?** `bun run server:preview-tunnel` starts the
> app with a separate preview database and exposes it through a Cloudflare
> Quick Tunnel. Preview only — see
> [docs/README.md](docs/README.md#preview-lewat-cloudflare-tunnel-ringkasan).

## Quickstart — Docker (self-hosted)

Try it on your own machine with one command (Docker only — secrets are
generated for you, the app binds to localhost, migrations run on start):

```sh
git clone https://github.com/sandikodev/musang.git
cd musang
sh deploy/buat-secret.sh && docker compose --env-file .env -f deploy/compose.quickstart.yaml up --build
```

Open <http://localhost:3000/setup> and paste the `SETUP_TOKEN` from the
generated `.env`. This quickstart is for trying the app — no HTTPS, sweep,
or backup.

For production on a small VPS with a domain pointing at it, use the full
Compose stack: Caddy (HTTPS) → app (Bun) + alert sweep sidecar + optional
Litestream backup.

```sh
cp apps/server/.env.example .env   # set DOMAIN, BETTER_AUTH_URL, and the three secrets
docker compose up -d --build
```

Then open `https://your-domain.example.com/setup` to create the first admin.

The repository also ships a guided, non-DevOps-friendly VPS path —
bootstrap (Docker, firewall, fail2ban), secret generation on the server,
deploy/rollback, and a restore drill — in
[deploy/README.md](deploy/README.md) and the operations
[runbook](deploy/README.md#runbook-operasi). Secrets are always generated and entered on the
server itself, never sent through chat or committed.

## Adding accounts and inviting people, one by one

There are two different lists in this app, and keeping them apart is the
whole security model:

1. **Monitored profiles** — the Muse accounts being watched. An admin adds
   them in `/admin` by pasting email addresses (one per line), or from the
   CLI: `bun run server:add-account alice@example.com bob@example.com`. A profile
   is just a label plus quota/status data; it holds **no credentials**.
2. **Dashboard users** — the humans who sign in here. Each person is invited
   individually: in `/admin`, create an invitation for their email address
   and role (`admin`, `member`, or `viewer`). The single-use link is shown
   once, expires after 24 hours, only works for that exact email address,
   and can be revoked. The invitee opens the link, sets a password, and can
   then add a passkey and TOTP under `/keamanan` (“security”). CLI
   equivalent: `bun run server:invite alice@example.com member`.
   Inviting a whole team? Paste a list of emails into the bulk-invite box
   in `/admin` — one single-use link per person, duplicates and existing
   users skipped automatically.

To let an account report its own quota, issue it a pairing token in `/admin`
(or `bun run server:token-create alice@example.com`). The token is shown once; whoever
runs that account's check-in script keeps it, and the dashboard only ever
stores a hash. Revoke anytime with `bun run server:token-revoke alice@example.com`
or from the admin console.

## Security model: pairing without passwords

- **No muse.ai credentials, ever.** The app never accepts, stores, or
  transmits a monitored account's password or session cookie. There is no
  field for one, and the contribution rules forbid adding one.
- **Scoped, signed check-ins.** Each profile's token
  (`pk_<id>_<secret>`) can do exactly one thing: `POST /api/checkin`.
  Requests carry an HMAC-SHA256 signature over
  `timestamp.nonce.idempotency-key.body`, a 5-minute freshness window, a
  single-use nonce (replay → `409`), and an idempotency key (safe retries).
- **Hashes at rest.** The database stores only the SHA-256 hash of each
  pairing secret; the secret itself is derived from a server-side master
  secret. A leaked database alone cannot forge check-ins. Rotating the
  master secret rotates every token.
- **Invite-only auth.** Better Auth with passkeys (bound to your domain)
  and TOTP; the first admin requires a setup token; invitations are
  single-use, expiring, email-bound, and revocable.
- **Small blast radius.** App container: no public port, read-only
  filesystem, non-root, `cap_drop: [ALL]`, resource limits. Caddy adds HSTS
  and friends and caps request bodies at 1 MB. Secrets live in a `600`
  `.env` on the server; the UI and logs never print them.

Details: [docs/README.md](docs/README.md#pairing-api--check-in-bertanda-tangan-ringkasan-kontrak),
[SECURITY.md](SECURITY.md), and the
[architecture decision records](docs/adr/0002-pairing-tanpa-kredensial.md).

## Architecture in one breath

```text
Internet ──► Caddy (automatic HTTPS) ──► SvelteKit app on Bun ──► SQLite (WAL)
                                              │                        │
                          sweep sidecar (1/min)┘                        └─► Litestream ──► S3/R2
                          alerts + outbox ──► Web Push / Telegram / email webhook
```

SvelteKit 3 + Svelte 5 (runes) + TypeScript strict, Tailwind CSS v4,
Valibot at every boundary, Better Auth (invite-only, passkey + TOTP),
Drizzle over `bun:sqlite`. Routes stay thin and call application use-cases;
the domain layer (`packages/core`, `@musang/core`: quota rules, alerts,
pairing HMAC, persona/mailbox contracts) is pure and heavily
tested; dependency direction is enforced by dependency-cruiser. Timestamps
are stored as UTC epoch milliseconds and displayed in Asia/Jakarta.

The native shell lives in `apps/native/src-tauri/` (Rust core, identifier
`dev.sandiko.musang`) with its bundled instance-picker page in
`apps/native/shell/`; generated Android/Apple projects (`apps/native/src-tauri/gen/`) are
not committed and are regenerated per build. Remote instance pages get no
native-bridge access (capabilities are `core:default` only, no
`remote.urls`).

The repo is a Bun-workspaces monorepo: `apps/server` (this app),
`apps/native` (Tauri shell), `packages/core` (pure domain),
`packages/brand` (assets + design tokens),
`deploy/` (Docker/Caddy/Litestream/VPS), `tools/` and `config/` — root
scripts (`bun run dev`, `bun run build`, `bun run verify`) delegate to the
right workspace. Read more in [docs/architecture.md](docs/architecture.md)
and the ADRs in [docs/adr/](docs/adr/0001-stack-opsi-a.md).

## Deployment paths

| Path                                                  | Status                                                                                                                                                             | Guide                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Local with Bun                                        | ✅ Supported                                                                                                                                                       | Quickstart above, [deploy/README.md](deploy/README.md)                                     |
| Docker quickstart (localhost)                         | ✅ Supported for trying the app                                                                                                                                    | Quickstart above, [deploy/README.md](deploy/README.md)                                     |
| Docker Compose on your own VPS (+ Caddy + Litestream) | ✅ Supported, recommended for production                                                                                                                           | [deploy/README.md](deploy/README.md), [deploy/README.md](deploy/README.md#runbook-operasi) |
| Cloudflare Tunnel preview                             | ✅ Supported for previews only                                                                                                                                     | [docs/README.md](docs/README.md#preview-lewat-cloudflare-tunnel-ringkasan)                 |
| Cloudflare Workers / Vercel hosting                   | 🗺️ Roadmap — the current build targets Bun + SQLite, so these need an adapter/database port first; a concrete portable profile is sketched in the deployment guide | [deploy/README.md](deploy/README.md), [Roadmap](#roadmap)                                  |

Configuration for every path is documented in
[deploy/README.md](deploy/README.md#konfigurasi-env).

## Native apps (Tauri 2) — trial builds

One native shell covers desktop and mobile; it is a thin instance picker
around your self-hosted server, not a second copy of the app:

| Platform | Bundle                      | Trial-build status                      |
| -------- | --------------------------- | --------------------------------------- |
| Windows  | NSIS installer, MSI         | Unsigned (SmartScreen warns)            |
| macOS    | Universal `.app`, DMG       | Ad-hoc signed, not notarized            |
| Linux    | AppImage, `.deb`, `.rpm`    | AppImage runs on Arch/Debian/Ubuntu     |
| Android  | APK (debug + release), AAB  | Debug APK installable; release unsigned |
| iOS      | `.app` (simulator + device) | Simulator runs; device build unsigned   |

There is **no official download yet**. Native bundles are built only in
the manual-only _Trial Build (Tauri)_ workflow
(`.github/workflows/trial-build.yml`, `workflow_dispatch` by the
maintainer), which uploads test artifacts retained for 14 days — it
creates no tag, no GitHub Release, and publishes nothing. An official
signed release happens only on the owner's explicit request. Until then,
build it yourself:

```sh
bun install --frozen-lockfile
bun run native:dev     # desktop dev window (needs Rust stable)
bun run native:build   # desktop bundle for your OS
```

Android needs the SDK/NDK + JDK 17, iOS needs Xcode on macOS, and Linux
needs WebKitGTK system packages. Full per-platform prerequisites,
commands, signing secrets for a future release, and what "unsigned" means
on each platform: [apps/native/README.md](apps/native/README.md)
.

## Everyday commands

| Command                                                  | What it does                                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `bun run verify`                                         | Every gate: guard script, Biome, svelte-check, tests, dependency-cruiser, Knip, build |
| `bun run test`                                           | `bun test` — domain, importer, pairing/HMAC, invite auth                              |
| `bun run check:format`                                   | Biome check + write                                                                   |
| `bun run server:add-account a@example.com b@example.com` | Add monitored profiles by email list                                                  |
| `bun run server:token-create alice@example.com`          | Create a pairing token (shown once)                                                   |
| `bun run server:token-revoke alice@example.com`          | Revoke all pairing tokens for a profile                                               |
| `bun run server:invite alice@example.com member`         | Create a 24-hour invitation link                                                      |
| `bun run server:sweep`                                   | Evaluate alerts and send the outbox (push/Telegram/email)                             |
| `bun run server:vapid`                                   | Generate a VAPID key pair for Web Push                                                |
| `bun run server:secret`                                  | Create/patch a production `.env` without printing secrets                             |
| `bun run db:check <file.db>`                             | Verify database integrity and count profiles                                          |
| `bun run db:snapshot <src> <dst>`                        | Consistent SQLite snapshot (`VACUUM INTO`)                                            |
| `bun run server:preview-tunnel`                          | One-command Cloudflare Tunnel preview                                                 |
| `bun run native:dev` / `bun run native:build`            | Native desktop shell (Tauri 2) dev window / bundle — see apps/native/README.md        |
| `bun run native:android` / `bun run native:ios`          | Native Android / iOS build (SDK/NDK/JDK 17, resp. Xcode)                              |
| `bun run check:audit`                                    | `bun audit --audit-level=high`                                                        |

## Roadmap

- [ ] English UI (the interface is currently Bahasa Indonesia) with i18n.
- [ ] First-class Cloudflare and Vercel deployment paths (adapter + hosted
      database port) alongside the Bun/Docker path.
- [ ] A tiny reference check-in client so each account can report quota
      with one command.
- [ ] More alert channels and per-user notification preferences.
- [ ] Public demo instance with synthetic data.
- [ ] Official signed native releases (Windows/macOS/Linux/Android/iOS)
      once the owner approves distribution and signing; trial builds are
      manual-only artifacts until then.

Ideas and votes live in GitHub Discussions and issues — see
[CONTRIBUTING.md](CONTRIBUTING.md).

## FAQ

**Is this affiliated with Meta or Muse?**
No. This is an independent, community open-source project. See the
disclaimer below.

**Do I need to give it my muse.ai password or cookies?**
Never. That is the point of the pairing design. Accounts report quota/status
with a scoped, signed, revocable token; the dashboard stores only a hash.

**How does quota data get in?**
Through signed check-ins (`POST /api/checkin`, see
[docs/README.md](docs/README.md#pairing-api--check-in-bertanda-tangan-ringkasan-kontrak)) or the built-in importer for the
project's JSON export format. Nothing scrapes or logs into muse.ai.

**Can anyone register on my instance?**
No. After the first admin is created at `/setup`, registration is
invite-only: single-use, 24-hour, email-bound links issued by an admin.

**Why Bun only? Why no Node.js/npm?**
One tool per job keeps the stack small, fast, and auditable: Bun runs,
installs, scripts, and tests; Biome formats and lints. The ban is enforced
by `bun run check:forbidden` and CI, and the production image is `oven/bun`.

**Why is the UI in Indonesian?**
The project started for an Indonesian team. Documentation is English-first
with an Indonesian twin, and an English UI is on the roadmap. Contributions
welcome.

**What do I need to self-host?**
A small VPS (1 vCPU / 2 GB RAM is enough), a domain, and optionally an
S3/R2 bucket for Litestream backups. Or just Bun on your own machine.

**Is my data backed up?**
If you enable the Litestream profile, the SQLite WAL replicates
continuously to S3/R2 with 30-day retention, and `deploy/restore-drill.sh`
proves restores work. A backup that has never been restored is not a
backup — run the drill monthly.

## Community

- **Landing & docs:** <https://sandikodev.github.io/musang/> (published
  from the `gh-pages` branch; `main` stays source-only)
- **Discussions:** <https://github.com/sandikodev/musang/discussions> —
  Q&A, ideas, show and tell, and community coordination
- **Wiki:** <https://github.com/sandikodev/musang/wiki> — community
  guides and shared notes
- **Issues:** <https://github.com/sandikodev/musang/issues> — bugs and
  concrete feature requests

## Contributing

Contributions are welcome — code, docs, translations, and check-in clients
especially. Please read [CONTRIBUTING.md](CONTRIBUTING.md) (Bun + Biome, the
convention bans, and how to run the gates) and our
[Code of Conduct](CODE_OF_CONDUCT.md). Security issues go through
[SECURITY.md](SECURITY.md), not public issues.

<p align="center">
	<img
		src="packages/brand/assets/mascot.svg"
		alt="Musang, the civet night-watchman mascot"
		width="180"
	>
</p>

> Brand assets (logo, mascot, banner, social preview, screenshot, demo GIF,
> favicon, PWA icons) are generated deterministically from one vector source:
> run `bun run brand:assets` (Python 3 + Pillow) after changing the mascot.

## Disclaimer

Musang Online is an independent open-source project. It is **not
affiliated with, endorsed by, or sponsored by Meta** or the Muse product
team. “Muse” is referenced only to describe which accounts this dashboard
helps you monitor. Use it in line with the terms of the services you
connect it to, and only for accounts you own or are authorized to monitor.

## License

[MIT](LICENSE) © 2026 sandikodev
