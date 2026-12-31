<!--
Thanks for contributing to Pantau Akun Muse!
Please read CONTRIBUTING.md first — Bun + Biome only, and the banned
conventions (Node/npm/yarn/pnpm/TSX/JSX/React/CommonJS, monitored-account
passwords/cookies) are enforced by tooling.
-->

## What changed

<!-- What does this PR do, and why? Link the issue it closes, if any. -->

Closes #

## How it was verified

<!-- Commands run and their results, e.g. `bun run verify` green,
     new tests added, manual check on a local instance. -->

- [ ] `bun run verify` is green (guard script, Biome, svelte-check, tests,
      dependency-cruiser, Knip, build)
- [ ] New/changed behavior has tests (`bun test`), especially for auth,
      invites, and pairing

## Checklist

- [ ] No Node.js/npm/npx/yarn/pnpm, TSX/JSX, React, ESLint/Prettier, or
      CommonJS introduced; `bun.lock` is the only lockfile
- [ ] No secrets, real email addresses, or monitored-account
      passwords/cookies in code, tests, logs, or screenshots
      (`example.com` examples only)
- [ ] Database changes ship as a new hand-written, backward-compatible
      migration in `drizzle/NNNN_name.sql` (existing migrations untouched)
      and `src/lib/server/schema.ts` is in sync — or no database change
- [ ] Documentation updated where behavior changed (README.md and
      README.id.md kept in sync for shared content; relative links checked)
- [ ] Conventional Commit title (`feat:`, `fix:`, `docs:`, …)
- [ ] Big decisions recorded as an ADR in `docs/adr/` — or not applicable
