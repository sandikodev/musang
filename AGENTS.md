# AGENTS.md — Musang Online

Canonical instructions for coding agents and contributors. Read
[CONTRIBUTING.md](CONTRIBUTING.md) first; this file is the short,
non-negotiable summary. If the two ever disagree, CONTRIBUTING.md and the
ADRs in `docs/adr/` win — and fix the disagreement in the same change.

## What this is

Musang Online — _Muse you musti liat, Muse watcher_: a self-hosted,
mobile-first quota watch for multiple Meta Muse (muse.ai) accounts, and
the home of its community. Unofficial; not affiliated with Meta. Credit:
**sandikodev**. App identifier: `dev.sandiko.musang` (permanent).

## Structure

```text
apps/server/      SvelteKit 3 + Bun daemon+GUI; routes/scripts tipis,
                  use-case di src/lib/server/application (runtime = composition root)
apps/native/      Tauri 2 desktop/mobile (src-tauri + shell instance picker
                  + kamar akun Muse terisolasi di perangkat, ADR 0009)
apps/cli/         `musang` CLI (status akun, daemon start/stop/restart/logs +
                  daemon status, bridge, gateway, mcp serve)
apps/mcp/         MCP server stdio + Streamable HTTP loopback (status + bridge)
apps/gateway/     LLM gateway loopback PAYG (Meta Model API key sendiri)
packages/core/    pure domain core (@musang/core): quota, pairing,
                  persona/presence, mailbox contracts — no framework
packages/brand/   brand assets + design tokens — the one source
deploy/           Dockerfile, compose, Caddy, Litestream, VPS/systemd
tools/            dev/check tooling
config/           knip, dependency-cruiser, gitleaks configs
docs/             canonical architecture + ADRs + index
```

The `gh-pages` branch is an orphan Astro + Bun site (landing, docs,
community) served at <https://sandikodev.github.io/musang/>. It shares no
history with `main`; brand assets there must stay identical to
`packages/brand/`. `packages/core` holds the pure domain (ADR 0008);
surfaces consume it, it never imports `apps/`.

## Stack rules

- **Bun only** (runtime, package manager, script/test runner) and
  **Biome only** (format, lint, imports). One `bun.lock` at the root,
  Bun workspaces `apps/*`, `packages/*`.
- Banned everywhere: Node.js, npm, npx, yarn, pnpm, foreign lockfiles,
  TSX/JSX, React, ESLint, Prettier, CommonJS. `bun run check:forbidden`
  enforces this.
- SvelteKit 3 + Svelte 5 runes, TypeScript strict, Tailwind CSS v4,
  Valibot at every boundary, Better Auth, Drizzle over `bun:sqlite`.
- Dependencies are pinned exactly. A library that pulls Node-only tooling
  does not go in.

## Verify before claiming done

```sh
bun install --frozen-lockfile
bun run verify
```

`verify` = forbidden-conventions check, Biome, svelte-check, tests,
dependency-cruiser, Knip, production build. Also inspect your own diff for
secrets and stray files, and confirm CI + Secret scan are green on GitHub
(and GitHub Pages live, for `gh-pages` changes) before reporting success.

## Identity and credit

- Every commit is authored **sandikodev <androxoss@hotmail.com>**. Set
  `git config user.name sandikodev` and
  `git config user.email androxoss@hotmail.com` before committing.
- The project is credited to sandikodev. Do not attach any other brand or
  organization name to the project, repo, or identifiers.

## Security invariants

- **Never store Muse account passwords or session cookies**, in any form,
  anywhere. Accounts report quota via scoped, hashed pairing tokens
  (HMAC + timestamp + nonce + idempotency) or manual check-in.
- Registration is invite-only; the first owner is created at `/setup`
  while zero users exist (SETUP_TOKEN hardening optional when set,
  ADR 0009). Do not add public sign-up or a shared default password.
- Secrets live only in server-side `.env` (mode 600), created on the
  server. Never commit `.env`, `.env.preview`, databases, or exports, and
  never send secrets through chat or issues.
- Do not delete or overwrite a maintainer's local `.env.preview` or
  `data/` preview database; they are local state, not repo content.

## Releases

Trial builds (`trial-build.yml`, manual dispatch) are **not** releases.
Tags and GitHub Releases are created **only on the maintainer's explicit
request** — never automatically on commit or push. CI and the Pages
deploy are not releases.
