# GitHub About — repository settings checklist

Copy-paste material for the repository's **About** panel and community
settings on GitHub (`sandikodev/pantau-akun-muse`). This file is for the
maintainer; it is not part of the product documentation.

## Description (≤ 350 characters)

```text
Mobile-first, self-hosted dashboard to monitor all your Muse accounts — quota, status & mutual alerts — without ever storing a password. Invite-only passkey/TOTP auth, HMAC-signed pairing check-ins. SvelteKit 3 + Bun + SQLite, Docker/Caddy/Litestream. MIT.
```

Character count: 256 / 350.

Shorter alternative, if a punchier line is preferred:

```text
Watch over all your Muse accounts from one calm, mobile-first dashboard — quota, status, mutual alerts, zero passwords stored. SvelteKit 3 + Bun, self-hosted with Docker. MIT.
```

## Website / homepage

No public homepage yet. Until a demo/docs site exists, leave the website
field empty or point it at the README. Once a public demo with synthetic
data is deployed, use that URL here and in the README. Do **not** point it
at a private production instance.

## Topics

Suggested (GitHub allows up to 20):

```text
sveltekit
svelte
bun
typescript
sqlite
drizzle
better-auth
passkey
totp
self-hosted
dashboard
monitoring
quota
pwa
web-push
docker
caddy
litestream
indonesia
open-source
```

## Social preview

Upload `docs/assets/social-preview.png` under
**Settings → General → Social preview** (1280×640 recommended). The README
banner is `docs/assets/banner.png`; logo and mascot live alongside it in
`docs/assets/`.

## Repository settings

- **Features:** enable Issues and Discussions; disable Wiki and Projects
  unless they get real use (docs live in `docs/`).
- **Pull requests:** allow squash merging only; suggest updating branches;
  auto-delete head branches.
- **Branch protection (`main`):** require the CI `verify` check to pass and
  require branches to be up to date before merging.
- **Security:** enable private vulnerability reporting (referenced by
  `SECURITY.md`), Dependabot alerts, and secret scanning with push
  protection.
- **Releases:** tag `v0.1.0` to match `CHANGELOG.md`; use the changelog
  entry as the release notes.

## Suggested labels

Beyond GitHub's defaults (`bug`, `enhancement`, `documentation`,
`good first issue`, `help wanted`, `question`, `duplicate`, `invalid`,
`wontfix`):

| Label             | Color suggestion | Use for                                                    |
| ----------------- | ---------------- | ---------------------------------------------------------- |
| `area: auth`      | `#5319e7`        | Invites, passkey, TOTP, sessions, roles                    |
| `area: pairing`   | `#0e8a16`        | Check-in API, tokens, HMAC                                 |
| `area: alerts`    | `#d93f0b`        | Web Push, Telegram, email webhook, outbox                  |
| `area: dashboard` | `#1d76db`        | UI, PWA, quota display                                     |
| `area: deploy`    | `#fbca04`        | Docker, Caddy, Litestream, VPS scripts                     |
| `area: docs`      | `#0075ca`        | README, guides, translations                               |
| `i18n`            | `#c5def5`        | English UI and other translations                          |
| `security`        | `#b60205`        | Hardening (not vulnerability reports — those stay private) |
| `roadmap`         | `#6f42c1`        | Tracked roadmap items from the README                      |
| `needs-triage`    | `#ededed`        | New issues awaiting a maintainer look                      |

## Suggested Discussions categories

| Category      | Format            | Purpose                                           |
| ------------- | ----------------- | ------------------------------------------------- |
| Announcements | Announcement      | Releases, security notices, roadmap updates       |
| Q&A           | Question / answer | Setup and self-hosting help                       |
| Ideas         | Open-ended        | Feature ideas and roadmap voting                  |
| Show and tell | Open-ended        | Screenshots, check-in clients, deployment stories |
| Polls         | Poll              | Occasional priority votes                         |

Pin a welcome post linking the README, `CONTRIBUTING.md`, and
`SECURITY.md`, and a reminder that monitored accounts' passwords/cookies
must never be shared in issues or discussions.
