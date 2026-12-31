# Security Policy

Pantau Akun Muse is a self-hosted dashboard that watches over people's
accounts. Its core promise is that it **never accepts, stores, or transmits
a monitored account's muse.ai password or session cookie** — accounts
report in with scoped, HMAC-signed, revocable pairing tokens, and dashboard
access is invite-only with passkey/TOTP support. Security reports that
protect that promise are taken seriously.

## Supported versions

| Version                      | Supported                 |
| ---------------------------- | ------------------------- |
| 0.1.x (latest release)       | ✅                        |
| Older / unreleased snapshots | ❌ — please upgrade first |

Only the latest release receives security fixes. Because this is
self-hosted software, “supported” also means: keep your instance updated,
run it behind HTTPS (the bundled Caddy setup does this), and keep your
`.env` secrets private and backed up.

## Reporting a vulnerability

**Please do not open a public issue for security vulnerabilities.**

Instead, use GitHub's private vulnerability reporting on this repository:
**Security → Report a vulnerability**
(<https://github.com/sandikodev/pantau-akun-muse/security/advisories/new>).
That opens a private advisory visible only to you and the maintainers.

Please include, as far as you can:

- What the issue is and which component it affects (auth/invites, pairing
  check-in, admin console, push/alerts, deployment scripts, …).
- Steps to reproduce, ideally against a local instance with synthetic data
  (`example.com` addresses only — never real users' data or secrets).
- The version/commit you tested and your deployment path (local Bun,
  Docker/VPS).
- Impact as you see it: what an attacker gains, and what access they need
  first (unauthenticated, invited user, pairing token holder, …).

You can expect an acknowledgement within a few days. We will keep you
informed while we investigate, credit you in the advisory/release notes
unless you prefer to stay anonymous, and ask you to hold public disclosure
until a fix is released (coordinated disclosure). There is no bug bounty;
this is a small community project — but there is genuine gratitude.

## Scope

In scope, especially:

- Bypassing invite-only registration, the first-admin setup token, or role
  checks (`admin`/`member`/`viewer`, per-profile access).
- Forging, replaying, or escalating pairing check-ins beyond the
  `checkin:write` scope of a single profile.
- Leaking secrets (`.env` values, pairing secrets, VAPID private key,
  invitation tokens) through the UI, logs, API responses, or error pages.
- Session, passkey, or TOTP weaknesses; XSS/CSRF in the dashboard or admin
  console.
- Container/deployment escapes in the bundled Docker Compose + Caddy setup.

Out of scope:

- Vulnerabilities in muse.ai or other third-party services — report those
  to their owners. This project is not affiliated with Meta/Muse.
- Attacks that require already-compromised server, database **plus** master
  secret, or a victim's unlocked device/passkey.
- Missing hardening on a deployment that ignores the documented setup
  (e.g. exposing the app port directly without HTTPS).

## Operator hardening checklist

If you self-host, the short version:

- Generate secrets on the server (`bun run secret:buat` /
  `deploy/buat-secret.sh`); `.env` stays `600`, never committed, never sent
  through chat.
- Keep `DOMAIN`/`BETTER_AUTH_URL` stable — passkeys are bound to the domain.
- Enable Litestream backups and run the restore drill monthly
  (`deploy/restore-drill.sh`).
- Revoke pairing tokens and invitations you no longer need; rotate the
  pairing master secret if you suspect it leaked (this rotates all tokens).
- Update promptly when a security release is announced.
