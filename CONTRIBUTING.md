# Contributing to Musang Online

Thanks for helping! Code, documentation, translations, and check-in clients
are all welcome. This guide is short because the rules are few — but they
are enforced by tooling, so please read them before your first PR.

> The interface and much of the codebase are currently in Bahasa Indonesia;
> documentation is English-first. Issues and PRs in either language are
> welcome.

> Coding agents: start with [AGENTS.md](AGENTS.md) — the short canonical
> rule set — then read this guide.

## The one-tool rule

One tool per job, no exceptions:

| Job                                                  | Tool                                                                       |
| ---------------------------------------------------- | -------------------------------------------------------------------------- |
| Runtime, package manager, script runner, test runner | **Bun** 1.4.4 (only)                                                       |
| Formatter, linter, import organizer                  | **Biome** (only)                                                           |
| Framework                                            | SvelteKit 3 + Svelte 5 (runes), TypeScript strict                          |
| Styling                                              | Tailwind CSS v4                                                            |
| Validation                                           | Valibot at every boundary                                                  |
| Auth                                                 | Better Auth (invite-only, passkey + TOTP)                                  |
| Database                                             | Drizzle over `bun:sqlite` (WAL), hand-written SQL migrations               |
| Native shell (desktop + mobile)                      | Tauri 2 (`apps/native/src-tauri/` Rust core + `apps/native/shell/` picker) |

### Banned conventions

The following must not appear anywhere in the repo — `bun run check:forbidden`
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

## Repository structure

Bun workspaces, one `bun.lock` at the root; root scripts delegate so
`bun run dev` / `build` / `verify` work from the root
([ADR 0007](docs/adr/0007-struktur-monorepo.md)):

```text
apps/server/      SvelteKit + Bun server (@musang/server): src, static,
                  drizzle, operational scripts, .env.example
apps/native/      Tauri 2 shell (@musang/native): src-tauri + shell
apps/cli/         `musang` CLI read-only (@musang/cli)
apps/mcp/         MCP server stdio read-only (@musang/mcp)
apps/gateway/     LLM gateway loopback PAYG (@musang/gateway)
packages/core/    pure domain core (@musang/core): quota, pairing,
                  persona/presence, mailbox contracts
packages/brand/   brand assets + design tokens (@musang/brand, one source)
deploy/           Dockerfile, compose, Caddyfile, Litestream, VPS scripts
tools/            dev/check tooling (preview tunnel, smoke, guard scripts)
config/           knip, dependency-cruiser, gitleaks configs
docs/             canonical architecture + ADRs + index (guides live with
                  their code: deploy/README.md, apps/native/README.md, …)
```

`packages/core` is the pure domain layer (ADR 0008): quota and pairing
rules plus persona/presence and mailbox contracts, with no framework,
auth, or storage imports. The server consumes it as `@musang/core`;
the CLI/MCP surfaces consume the same package and talk to the daemon
over HTTP with a surface token (`MUSANG_SURFACE_TOKEN` server-side,
`MUSANG_TOKEN` client-side); they never open the database.

What remains at the root, and why each entry must stay there:

| Entry                                                                                                          | Why root                                                              |
| -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `package.json`, `bun.lock`, `bunfig.toml`                                                                      | Bun workspace root; one lockfile for the whole repo                   |
| `biome.json`                                                                                                   | Biome discovers its config from the working directory upward          |
| `.gitignore`                                                                                                   | Git only reads the root one for repo-wide rules                       |
| `.dockerignore`                                                                                                | Docker only reads it from the build-context root (the repo root)      |
| `.editorconfig`                                                                                                | `root = true` anchor for editors                                      |
| `.gitleaksignore`                                                                                              | gitleaks looks for it at the scan-source root                         |
| `.github/`                                                                                                     | GitHub workflows, templates, Renovate config                          |
| `.config/`                                                                                                     | `mise` + `lefthook` configs (both tools support `.config/` discovery) |
| `apps/`, `packages/`, `deploy/`, `tools/`, `config/`, `docs/`                                                  | the structure above                                                   |
| `README.md`, `README.id.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `LICENSE` | GitHub community files, expected at the root                          |

Your local `.env` also lives at the root (gitignored): compose reads it via
`--env-file .env`, and the server dev script reads `../../.env`.

## Getting set up

For web work you need Bun 1.4.4 and nothing else. Native (Tauri) work
additionally needs Rust stable plus per-platform tooling — Linux
WebKitGTK packages, Xcode on macOS (required for iOS), Android SDK/NDK +
JDK 17 for Android. See [apps/native/README.md](apps/native/README.md)
for prerequisites and commands (`bun run native:dev`, `native:build`,
`native:android`, `native:ios`); the application identifier
`dev.sandiko.musang` is permanent, generated platform projects under
`apps/native/src-tauri/gen/` are never committed, and native trial builds run only
manually (`.github/workflows/trial-build.yml`) — official releases happen
only on the owner's explicit request, so never add a push/tag/schedule
trigger or a release/publish step to native workflows.

```sh
git clone https://github.com/sandikodev/musang.git
cd musang
bun install --frozen-lockfile
cp apps/server/.env.example .env   # local values; see deploy/README.md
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

`bun run verify` runs, in order: the guard script (`check:forbidden`),
Biome (`check:lint`), `svelte-check` (`check:types`), the test suite,
dependency-cruiser (`check:deps`), Knip (`check:knip`), and a production
build. Root script names are grouped English: `server:`, `native:`,
`brand:`, `db:`, `check:` (plus the `dev`/`build`/`start`/`test`/`verify`
aliases). **A PR is ready when
`bun run verify` is green.** Use `bun run check:format` (Biome check + write) to
fix formatting instead of hand-tuning style.

Notes for tests:

- Tests live next to the code (`*.test.ts`) and run on `bun test` — no
  Jest/Vitest, no Node test runner.
- The domain layer (`packages/core/`, `@musang/core`) is pure: quota
  rules, alert rules, pairing HMAC, and mailbox transitions are tested
  without a database or network. Keep it that way; routes and operational
  scripts stay thin and call application use-cases
  (`apps/server/src/lib/server/application/`), never the db/schema/env/
  migrate adapters directly (composition root: `application/runtime.ts`),
  and dependency direction (routes/scripts → application → core; core
  never imports `apps/`; UI never imports server code) is enforced by
  dependency-cruiser.
- New behavior needs a test. Security-relevant behavior (pairing, invites,
  auth) needs a test that fails without your change.

## Database migrations

- Hand-written SQL in `apps/server/drizzle/NNNN_name.sql`, reviewed like code.
  `drizzle-kit` is intentionally not used (it pulls in banned tooling —
  see [ADR 0003](docs/adr/0003-migrasi-manual-dan-typescript-6.md)).
- Migrations must be backward-compatible by one step and are **never**
  edited after they have shipped; add a new one instead.
- Keep `apps/server/src/lib/server/schema.ts` (the Drizzle schema) in sync — it mirrors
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
