/**
 * Pairing check-in per profil.
 *
 * Token yang diberikan sekali ke pemilik profil berbentuk `pk_<id>_<secret>`.
 * Secret diturunkan dari PAIRING_MASTER_SECRET + id token dengan HMAC, sehingga
 * server dapat memverifikasi tanda tangan tanpa menyimpan secret mentah:
 * database hanya menyimpan hash SHA-256 secret. Bocornya database saja tidak
 * cukup untuk memalsukan check-in; bocornya master secret berarti rotasi semua token.
 */

const encoder = new TextEncoder();

export function toHex(bytes: Uint8Array): string {
	return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hmacHex(key: string, message: string): Promise<string> {
	const cryptoKey = await crypto.subtle.importKey(
		'raw',
		encoder.encode(key),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
	return toHex(new Uint8Array(signature));
}

export async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
	return toHex(new Uint8Array(digest));
}

/** Secret pairing diturunkan deterministik dari master secret dan id token. */
export async function derivePairingSecret(masterSecret: string, tokenId: string): Promise<string> {
	return hmacHex(masterSecret, `pairing:${tokenId}`);
}

export function formatPairingToken(tokenId: string, secret: string): string {
	return `pk_${tokenId}_${secret}`;
}

export function parsePairingToken(token: string): { tokenId: string; secret: string } | null {
	const match = /^pk_([A-Za-z0-9-]+)_([0-9a-f]{64})$/.exec(token.trim());
	if (!match?.[1] || !match[2]) return null;
	return { tokenId: match[1], secret: match[2] };
}

export interface SignedCheckin {
	timestamp: string;
	nonce: string;
	idempotencyKey: string;
	rawBody: string;
}

export function canonicalCheckin(input: SignedCheckin): string {
	return `${input.timestamp}.${input.nonce}.${input.idempotencyKey}.${input.rawBody}`;
}

export async function signCheckin(secret: string, input: SignedCheckin): Promise<string> {
	return hmacHex(secret, canonicalCheckin(input));
}

export function timingSafeEqualHex(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

export async function verifyCheckinSignature(
	secret: string,
	input: SignedCheckin,
	signature: string
): Promise<boolean> {
	const expected = await signCheckin(secret, input);
	return timingSafeEqualHex(expected, signature.toLowerCase());
}

/** Jendela anti-replay: timestamp check-in tidak boleh melenceng lebih dari 5 menit. */
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

export function timestampFresh(timestamp: string, now: number): boolean {
	const parsed = Number(timestamp);
	if (!Number.isFinite(parsed)) return false;
	return Math.abs(now - parsed) <= MAX_CLOCK_SKEW_MS;
}
