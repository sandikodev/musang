# Pairing API — signed check-ins

Each monitored profile reports its quota/status by **checking in** with its
own pairing token. This is the only machine-facing write API in Pantau Akun
Muse, and it is designed around one invariant:

> **A monitored account's muse.ai password or session cookie is never
> accepted, stored, or transmitted.** A pairing token can do exactly one
> thing — report quota/status for one profile — and it can be revoked at
> any time without touching the account itself.

Design rationale: [ADR 0002](adr/0002-pairing-tanpa-kredensial.md).

## Getting a token

An admin issues a token per profile in `/admin`, or from the CLI:

```sh
bun run token:buat alice@example.com
```

The token is shown **once** and looks like:

```text
pk_<token-id>_<secret>
```

where `<secret>` is 64 lowercase hex characters. Store it wherever the
check-in client runs (a secret manager or a `600` file). The server stores
only the SHA-256 hash of the secret; the secret itself is derived from the
server-side `PAIRING_MASTER_SECRET`, so a leaked database alone cannot
forge check-ins. Rotating the master secret invalidates every token.

Revoke all tokens for a profile in `/admin` or with:

```sh
bun run token:cabut alice@example.com
```

Tokens may also carry an expiry; expired or revoked tokens are rejected.

## Endpoint

```http
POST /api/checkin
```

### Headers

| Header            | Required    | Value                                                                                                                             |
| ----------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `Authorization`   | yes         | `Bearer pk_<token-id>_<secret>`                                                                                                   |
| `x-timestamp`     | yes         | Current time as epoch **milliseconds** (decimal string). Must be within ±5 minutes of server time.                                |
| `x-nonce`         | yes         | Unique random string per request, per token. Reusing a nonce is rejected as a replay.                                             |
| `idempotency-key` | yes         | Unique key per logical check-in, per profile. Retrying with the same key returns the original result instead of double-recording. |
| `x-signature`     | yes         | Lowercase hex HMAC-SHA256, see below.                                                                                             |
| `Content-Type`    | recommended | `application/json`                                                                                                                |

### Signature

Sign the canonical string

```text
<timestamp>.<nonce>.<idempotency-key>.<raw-body>
```

with HMAC-SHA256, keyed by the token's `<secret>` (the hex part after the
last `_`), and send the lowercase hex digest as `x-signature`. Sign the
**exact raw body bytes** you send — re-serializing the JSON after signing
will break the signature. Comparison on the server is timing-safe.

### Body (schema version 1)

```json
{
	"version": 1,
	"usedPercent": 42,
	"resetAt": "2027-01-01T00:00:00.000Z",
	"status": "siap",
	"currentTask": "Reviewing the release notes",
	"recordedAt": "2026-12-31T02:54:14.000Z"
}
```

| Field         | Type                           | Required            | Notes                                                                                                                                         |
| ------------- | ------------------------------ | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`     | `1`                            | yes                 | Literal schema version.                                                                                                                       |
| `usedPercent` | number                         | yes                 | Quota used, `0`–`100`.                                                                                                                        |
| `resetAt`     | ISO 8601 timestamp or `null`   | no                  | When the quota resets, if known.                                                                                                              |
| `status`      | enum                           | no (default `siap`) | One of `siap` (ready), `sibuk` (busy), `istirahat` (resting), `bermasalah` (having trouble). The enum values are Indonesian, matching the UI. |
| `currentTask` | string (≤ 200 chars) or `null` | no                  | Short human-readable note about what the account is doing.                                                                                    |
| `recordedAt`  | ISO 8601 timestamp             | no                  | When the measurement was taken; defaults to server receive time.                                                                              |

Payloads are validated with Valibot; anything outside this schema is
rejected with `422` and nothing is recorded.

### Responses

Success — first delivery:

```http
HTTP/1.1 200 OK
Content-Type: application/json

{ "ok": true, "duplicate": false, "profile": "alice@example.com" }
```

Success — idempotent retry (same `idempotency-key` for this profile; the
check-in is **not** recorded twice):

```json
{ "ok": true, "duplicate": true, "profile": "alice@example.com" }
```

Errors return `{ "error": "<message>" }` (messages are currently in Bahasa
Indonesia) with one of these statuses:

| Status | Meaning                                                                                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `400`  | A required signature header (`x-timestamp`, `x-nonce`, `idempotency-key`, `x-signature`) is missing.                                                                                             |
| `401`  | Token malformed/unknown/revoked/expired, timestamp outside the ±5-minute window, or signature invalid.                                                                                           |
| `404`  | The token's profile no longer exists.                                                                                                                                                            |
| `409`  | Nonce already used with this token — replay rejected. (Use a fresh nonce per request; retries of the _same_ logical check-in should reuse the idempotency key with a fresh nonce and signature.) |
| `422`  | Body is not valid JSON or does not match schema version 1.                                                                                                                                       |

On a successful first delivery the server records the check-in and a quota
snapshot, updates the profile's status/current task/last-seen time, stamps
the token's last-used time, writes an activity event, and re-evaluates
alerts (low/critical quota, stale data).

## Example client (Bun)

No dependencies — WebCrypto does the signing:

```ts
// checkin.ts — run with: PAIRING_TOKEN=pk_… bun checkin.ts
const token = process.env.PAIRING_TOKEN ?? '';
const secret = token.split('_').at(-1) ?? '';

const body = JSON.stringify({
	version: 1,
	usedPercent: 42,
	resetAt: '2027-01-01T00:00:00.000Z',
	status: 'siap'
});
const timestamp = String(Date.now());
const nonce = crypto.randomUUID();
const idempotencyKey = crypto.randomUUID();

const key = await crypto.subtle.importKey(
	'raw',
	new TextEncoder().encode(secret),
	{ name: 'HMAC', hash: 'SHA-256' },
	false,
	['sign']
);
const signatureBytes = await crypto.subtle.sign(
	'HMAC',
	key,
	new TextEncoder().encode(`${timestamp}.${nonce}.${idempotencyKey}.${body}`)
);
const signature = [...new Uint8Array(signatureBytes)]
	.map((byte) => byte.toString(16).padStart(2, '0'))
	.join('');

const response = await fetch('https://musang.example.com/api/checkin', {
	method: 'POST',
	headers: {
		authorization: `Bearer ${token}`,
		'content-type': 'application/json',
		'x-timestamp': timestamp,
		'x-nonce': nonce,
		'idempotency-key': idempotencyKey,
		'x-signature': signature
	},
	body
});
console.log(response.status, await response.text());
```

## Client guidelines

- **Clock sync matters.** Keep the client clock within 5 minutes of real
  time (NTP); stale timestamps are rejected with `401`.
- **Retry safely.** On network failure, retry the same logical check-in
  with the same `idempotency-key`, a fresh nonce/timestamp, and a fresh
  signature. A `duplicate: true` response means the original landed.
- **Never log the token.** It is a bearer credential for one profile's
  check-ins. Treat `401` after a master-secret rotation as “ask an admin
  for a new token”, not as a reason to retry forever.
- **Report honestly and sparingly.** A check-in every few minutes (or on
  change) is plenty; profiles are marked stale after 24 hours without one.
