# Configuration

All configuration is environment variables, validated at startup with
Valibot (`src/lib/server/env.ts`): the app fails fast with a clear message
instead of starting half-configured. The canonical template is
[`.env.example`](../.env.example) — copy it to `.env` and fill it in.

Rules that apply everywhere:

- **Never commit a real `.env`** and never send its contents through chat.
  On a server, generate it in place (`bun run secret:buat` or
  `deploy/buat-secret.sh`); the file is written with `600` permissions and
  secrets are never printed.
- All examples below use placeholders and `example.com` addresses.
- Changing a secret has consequences, listed per variable. When in doubt,
  don't rotate casually.

## Required in production

| Variable                | Example (placeholder)        | Notes                                                                                                                                                                                     |
| ----------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DOMAIN`                | `musang.example.com`         | Public domain, **without** `https://`. Used by Caddy for automatic HTTPS and by Compose to build the app origin. DNS must point at the server before certificates can be issued.          |
| `BETTER_AUTH_URL`       | `https://musang.example.com` | Exact public URL; must match `DOMAIN`. Passkeys are bound to this domain — changing it later invalidates registered passkeys. Locally: `http://localhost:3000`.                           |
| `BETTER_AUTH_SECRET`    | `<random, ≥ 32 chars>`       | Signs auth/session data. Changing it invalidates existing sessions.                                                                                                                       |
| `SETUP_TOKEN`           | `<random, ≥ 16 chars>`       | One-time gate for creating the first admin at `/setup`. Keep it secret even after setup.                                                                                                  |
| `PAIRING_MASTER_SECRET` | `<random, ≥ 32 chars>`       | Master secret from which every pairing token secret is derived. Changing it invalidates **all** pairing tokens (every profile must be re-paired). See [`pairing-api.md`](pairing-api.md). |

Generate strong random values with Bun, for example:

```sh
bun -e "console.log(crypto.randomUUID() + crypto.randomUUID())"
```

…or let the tooling do it: `bun run secret:buat` creates/patches a
production `.env` (including a VAPID key pair) without printing any secret,
preserving values that are already set.

## Runtime (usually set by Compose)

| Variable        | Default / example                                 | Notes                                                                                         |
| --------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `DATABASE_PATH` | `/data/app.db` in Docker, `./data/app.db` locally | SQLite file path. The directory must be writable and persistent (Compose volume `app-data`).  |
| `HOST`          | `0.0.0.0`                                         | Bind address of the Bun server. In Compose the app has no public port; only Caddy is exposed. |
| `PORT`          | `3000`                                            | App port inside the container / on your machine.                                              |
| `APP_IMAGE_TAG` | `latest`                                          | Docker image tag built by the deploy script (set to the git SHA during deploys).              |
| `APP_VERSION`   | `0.1.0`                                           | Version label baked into the image / shown in readiness output.                               |
| `GIT_SHA`       | `unknown`                                         | Source revision label baked into the image.                                                   |

## Web Push (optional, recommended)

Generate the key pair with `bun run vapid:buat` (the secret-generation
script also creates one). Without these, the push channel is disabled and
shown as such in `/admin`.

| Variable            | Example (placeholder)      | Notes                                                                                               |
| ------------------- | -------------------------- | --------------------------------------------------------------------------------------------------- |
| `VAPID_PUBLIC_KEY`  | `<base64url, no padding>`  | Must be set together with the private key; startup fails if only one is present.                    |
| `VAPID_PRIVATE_KEY` | `<base64url, no padding>`  | Secret. Replacing the key pair invalidates existing push subscriptions — devices must re-subscribe. |
| `VAPID_SUBJECT`     | `mailto:admin@example.com` | Contact URI for push services; must be a `mailto:` address or an `https://` URL.                    |

## Litestream backup to S3/R2 (optional, strongly recommended)

Enables continuous SQLite WAL replication via the Compose `backup` profile
(`docker compose --profile backup up -d`), with daily snapshots and 30-day
retention. Use a dedicated bucket and least-privilege credentials, entered
directly on the server. See [`deploy-vps.md`](deploy-vps.md) and
[`runbook.md`](runbook.md).

| Variable                       | Example (placeholder)                           | Notes                                                                                                    |
| ------------------------------ | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `LITESTREAM_BUCKET`            | `musang-backups`                                | Bucket name. Empty disables backup.                                                                      |
| `LITESTREAM_REGION`            | `auto`                                          | `auto` for Cloudflare R2; the bucket's region for AWS S3.                                                |
| `LITESTREAM_ENDPOINT`          | `https://<account-id>.r2.cloudflarestorage.com` | R2 endpoint as shown; leave empty for AWS S3.                                                            |
| `LITESTREAM_ACCESS_KEY_ID`     | `<access-key-id>`                               | Secret-adjacent; bucket-scoped key only.                                                                 |
| `LITESTREAM_SECRET_ACCESS_KEY` | `<secret-access-key>`                           | Secret; never commit or share.                                                                           |
| `LITESTREAM_REPLICA_URL`       | `<replica-url>`                                 | Optional marker so `/admin` can show that backup is configured; the URL itself is not exposed in the UI. |

The matching `litestream.yml` is created from `litestream.yml.example` on
the server.

## Alert fallback channels (optional)

Web Push is the primary channel. Either fallback can be added; each is
enabled purely by setting its variables.

### Telegram

Create a bot via @BotFather, then set both variables (startup fails if only
one is present):

| Variable             | Example (placeholder) | Notes                                      |
| -------------------- | --------------------- | ------------------------------------------ |
| `TELEGRAM_BOT_TOKEN` | `<bot-token>`         | Secret; never shown in UI or logs.         |
| `TELEGRAM_CHAT_ID`   | `-1001234567890`      | Numeric chat/channel id (may be negative). |

### Email via HTTPS webhook

The app POSTs JSON `{ "to": …, "subject": …, "text": … }` to your webhook,
which is responsible for actual delivery:

| Variable              | Example (placeholder)              | Notes                                                            |
| --------------------- | ---------------------------------- | ---------------------------------------------------------------- |
| `EMAIL_WEBHOOK_URL`   | `https://hooks.example.com/alerts` | HTTPS endpoint that accepts the JSON payload.                    |
| `EMAIL_WEBHOOK_TOKEN` | `<webhook-token>`                  | Optional bearer-style token for your webhook; treat as secret.   |
| `EMAIL_ALERT_TO`      | `alerts@example.com`               | Recipient address. **Required** when `EMAIL_WEBHOOK_URL` is set. |

## Preview-only variables

`bun run preview:tunnel` uses a separate `.env.preview` and
`data/preview.db`, generated automatically with random secrets — you do not
need to edit it by hand. Named Cloudflare Tunnels additionally use a tunnel
token; see [`preview-cloudflare-tunnel.md`](preview-cloudflare-tunnel.md).
Preview configuration must never be reused for production.

## Minimal local `.env`

For trying the app on your own machine, this is enough (fill the three
secrets with random values):

```dotenv
DOMAIN=localhost
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=<random-at-least-32-characters>
SETUP_TOKEN=<random-at-least-16-characters>
PAIRING_MASTER_SECRET=<random-at-least-32-characters>
DATABASE_PATH=./data/app.db
HOST=127.0.0.1
PORT=3000
```

Then `bun run db:migrate`, `bun run --bun build`, `bun ./build`, and open
<http://127.0.0.1:3000/setup>.
