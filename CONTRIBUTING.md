# Contributing to Musang Online

Thanks for helping! Code, documentation, translations, and check-in clients
are all welcome. This guide is short because the rules are few — but they
are enforced by tooling, so please read them before your first PR.

> The interface and much of the codebase are currently in Bahasa Indonesia;
> documentation is English-first. Issues and PRs in either language are
> welcome.

## The one-tool rule

One tool per job, no exceptions:

| Job                                                  | Tool                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------ |
| Runtime, package manager, script runner, test runner | **Bun** 1.4.4 (only)                                         |
| Formatter, linter, import organizer                  | **Biome** (only)                                             |
| Framework                                            | SvelteKit 3 + Svelte 5 (runes), TypeScript strict            |
| Styling                                              | Tailwind CSS v4                                              |
| Validation                                           | Valibot at every boundary                                    |
| Auth                                                 | Better Auth (invite-only, passkey + TOTP)                    |
| Database                                             | Drizzle over `bun:sqlite` (WAL), hand-written SQL migrations |
| Native shell (desktop + mobile)                      | Tauri 2 (`src-tauri/` Rust core + `native-shell/` picker)    |

### Banned conventions

The following must not appear anywhere in the repo — `bun run larangan`
(the guard script; _larangan_ = “prohibitions”) and CI check for them:

- Node.js, npm, npx, yarn, pnpm — including lockfiles other than `bun.lock`
- TSX/JSX, React, ESLint, Prettier
- CommonJS (`require`, `module.exports`)
- Barrel files, `any`, type casts on external data, TypeScript
  enums/namespaces
- Secrets in client code, and — absolutely — **passwords or session cookies
  of monitored muse.ai accounts**, in any form, anywhere
- Unpinned dependencies: direct dependencies are pinned exactly
  (`exact = true` in `bunfig.toml`)

If a library you want pulls in Node-only tooling (postinstall scripts,
`tsx`, native Node modules), it does not go in. That is why, for example,
Web Push and the PWA icons are implemented with Bun/WebCrypto directly —
see the ADRs in [docs/adr/](docs/adr/0001-stack-opsi-a.md).

## Getting set up

For web work you need Bun 1.4.4 and nothing else. Native (Tauri) work
additionally needs Rust stable plus per-platform tooling — Linux
WebKitGTK packages, Xcode on macOS (required for iOS), Android SDK/NDK +
JDK 17 for Android. See [docs/native-builds.md](docs/native-builds.md)
for prerequisites and commands (`bun run tauri:dev`, `tauri:build`,
`tauri:android`, `tauri:ios`); the application identifier
`dev.sandiko.musang` is permanent, generated platform projects under
`src-tauri/gen/` are never committed, and native trial builds run only
manually (`.github/workflows/trial-build.yml`) — official releases happen
only on the owner's explicit request, so never add a push/tag/schedule
trigger or a release/publish step to native workflows.

```sh
git clone https://github.com/sandikodev/musang-online.git
cd musang-online
bun install --frozen-lockfile
cp .env.example .env   # local values; see docs/configuration.md
bun run db:migrate
bun run dev
```

For local `.env` values use `BETTER_AUTH_URL=http://localhost:3000`,
`DATABASE_PATH=./data/app.db`, and random secrets (see the README
quickstart). Never commit a real `.env`, and use `example.com` addresses in
examples, tests, and screenshots.

## How to test

```sh
bun run test      # bun test: domain, importer, pairing/HMAC, invite auth
bun run verify    # every gate, exactly like CI
```

`bun run verify` runs, in order: the guard script (`larangan`), Biome
(`lint`), `svelte-check` (`check`), the test suite, dependency-cruiser
(`deps:check`), Knip, and a production build. **A PR is ready when
`bun run verify` is green.** Use `bun run format` (Biome check + write) to
fix formatting instead of hand-tuning style.

Notes for tests:

- Tests live next to the code (`*.test.ts`) and run on `bun test` — no
  Jest/Vitest, no Node test runner.
- The domain layer (`src/lib/domain/`) is pure: quota rules, alert rules,
  and pairing HMAC are tested without a database or network. Keep it that
  way; routes stay thin and call application use-cases
  (`src/lib/server/application/`), and dependency direction
  (routes → application → domain; UI never imports server code) is enforced
  by dependency-cruiser.
- New behavior needs a test. Security-relevant behavior (pairing, invites,
  auth) needs a test that fails without your change.

## Database migrations

- Hand-written SQL in `drizzle/NNNN_name.sql`, reviewed like code.
  `drizzle-kit` is intentionally not used (it pulls in banned tooling —
  see [ADR 0003](docs/adr/0003-migrasi-manual-dan-typescript-6.md)).
- Migrations must be backward-compatible by one step and are **never**
  edited after they have shipped; add a new one instead.
- Keep `src/lib/server/schema.ts` (the Drizzle schema) in sync — it mirrors
  the SQL.

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat:`, `fix:`, `docs:`, …); PRs are squash-merged.
- Keep PRs focused; describe what changed and how you verified it. The PR
  template has a short checklist — fill it in honestly.
- Big decisions get an ADR in `docs/adr/` (next number, short: context,
  decision, consequences).
- Documentation changes: keep README.md and README.id.md in sync when you
  touch shared content, and check that relative links still resolve.

## Security

Never open a public issue for a vulnerability — follow
[SECURITY.md](SECURITY.md). And remember the project's core invariant: this
app must never accept, store, or transmit a monitored account's muse.ai
password or session cookie. A PR that adds such a field will be closed,
however convenient it looks.

## Code of Conduct

Participation is governed by our [Code of Conduct](CODE_OF_CONDUCT.md)
(Contributor Covenant 2.1). Be kind; we're building a small, calm tool.
