/**
 * Web Push sungguhan tanpa library Node: VAPID (RFC 8292) + enkripsi payload
 * aes128gcm (RFC 8291 / RFC 8188) memakai WebCrypto yang tersedia di Bun.
 * Library `web-push` klasik menarik modul https/crypto Node, jadi tidak dipakai.
 */

export interface PushSubscriptionKeys {
	endpoint: string;
	p256dh: string;
	auth: string;
}

export interface VapidKeys {
	publicKey: string;
	privateKey: string;
	subject: string;
}

export function base64UrlEncode(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function base64UrlDecode(value: string): Uint8Array {
	const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
	const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

function concat(...parts: Uint8Array[]): Uint8Array {
	const total = parts.reduce((sum, part) => sum + part.length, 0);
	const out = new Uint8Array(total);
	let offset = 0;
	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}
	return out;
}

const encoder = new TextEncoder();

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
	// HKDF-Expand manual via HMAC-SHA256 (RFC 5869).
	const blocks: Uint8Array[] = [];
	let previous = new Uint8Array(0);
	let produced = 0;
	for (let counter = 1; produced < length; counter++) {
		const hmacKey = await crypto.subtle.importKey(
			'raw',
			prk as BufferSource,
			{ name: 'HMAC', hash: 'SHA-256' },
			false,
			['sign']
		);
		const block = new Uint8Array(
			await crypto.subtle.sign(
				'HMAC',
				hmacKey,
				concat(previous, info, new Uint8Array([counter])) as BufferSource
			)
		);
		blocks.push(block);
		previous = block;
		produced += block.length;
	}
	return concat(...blocks).slice(0, length);
}

async function hkdfExtract(salt: Uint8Array, ikm: Uint8Array): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey(
		'raw',
		salt as BufferSource,
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	return new Uint8Array(await crypto.subtle.sign('HMAC', key, ikm as BufferSource));
}

async function importPublicKey(raw: Uint8Array): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		'raw',
		raw as BufferSource,
		{ name: 'ECDH', namedCurve: 'P-256' },
		true,
		[]
	);
}

export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
	const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
		'sign',
		'verify'
	]);
	const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
	const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
	if (!jwk.d) throw new Error('Gagal membuat kunci VAPID.');
	return { publicKey: base64UrlEncode(publicRaw), privateKey: jwk.d };
}

async function importVapidPrivateKey(keys: VapidKeys): Promise<CryptoKey> {
	const publicRaw = base64UrlDecode(keys.publicKey);
	if (publicRaw.length !== 65 || publicRaw[0] !== 0x04) {
		throw new Error('VAPID_PUBLIC_KEY harus titik P-256 tak terkompresi (65 byte).');
	}
	const x = base64UrlEncode(publicRaw.slice(1, 33));
	const y = base64UrlEncode(publicRaw.slice(33, 65));
	return crypto.subtle.importKey(
		'jwk',
		{ kty: 'EC', crv: 'P-256', x, y, d: keys.privateKey, ext: true },
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['sign']
	);
}

export async function vapidAuthorization(
	endpoint: string,
	keys: VapidKeys,
	nowSeconds = Math.floor(Date.now() / 1000)
): Promise<string> {
	const aud = new URL(endpoint).origin;
	const header = base64UrlEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
	const payload = base64UrlEncode(
		encoder.encode(JSON.stringify({ aud, exp: nowSeconds + 12 * 60 * 60, sub: keys.subject }))
	);
	const signingInput = `${header}.${payload}`;
	const privateKey = await importVapidPrivateKey(keys);
	const signature = new Uint8Array(
		await crypto.subtle.sign(
			{ name: 'ECDSA', hash: 'SHA-256' },
			privateKey,
			encoder.encode(signingInput) as BufferSource
		)
	);
	return `vapid t=${signingInput}.${base64UrlEncode(signature)}, k=${keys.publicKey}`;
}

export interface EncryptOptions {
	/** Hanya untuk test vector RFC 8291; produksi selalu acak. */
	salt?: Uint8Array;
	ephemeralKeyPair?: CryptoKeyPair;
	recordSize?: number;
}

/** Enkripsi payload sesuai RFC 8291 (aes128gcm, satu record). */
export async function encryptPushPayload(
	subscription: PushSubscriptionKeys,
	plaintext: Uint8Array,
	options: EncryptOptions = {}
): Promise<Uint8Array> {
	const uaPublic = base64UrlDecode(subscription.p256dh);
	const authSecret = base64UrlDecode(subscription.auth);
	if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
		throw new Error('Kunci p256dh subscription tidak valid.');
	}
	if (authSecret.length < 16) throw new Error('Secret auth subscription tidak valid.');
	const ephemeral =
		options.ephemeralKeyPair ??
		(await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']));
	const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey));
	const uaKey = await importPublicKey(uaPublic);
	const sharedSecret = new Uint8Array(
		await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, ephemeral.privateKey, 256)
	);
	const prk = await hkdfExtract(authSecret, sharedSecret);
	const keyInfo = concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic);
	const ikm = await hkdfExpand(prk, keyInfo, 32);
	const salt = options.salt ?? crypto.getRandomValues(new Uint8Array(16));
	const prk2 = await hkdfExtract(salt, ikm);
	const cek = await hkdfExpand(prk2, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
	const nonce = await hkdfExpand(prk2, encoder.encode('Content-Encoding: nonce\0'), 12);
	const recordSize = options.recordSize ?? 4096;
	// Padding delimiter 0x02 untuk record terakhir (RFC 8188).
	const padded = concat(plaintext, new Uint8Array([2]));
	if (padded.length + 16 > recordSize) throw new Error('Payload push terlalu besar.');
	const aesKey = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, [
		'encrypt'
	]);
	const ciphertext = new Uint8Array(
		await crypto.subtle.encrypt(
			{ name: 'AES-GCM', iv: nonce as BufferSource, tagLength: 128 },
			aesKey,
			padded as BufferSource
		)
	);
	const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
	header.set(salt, 0);
	new DataView(header.buffer).setUint32(16, recordSize, false);
	header[20] = asPublic.length;
	header.set(asPublic, 21);
	return concat(header, ciphertext);
}

export type FetchFn = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/**
 * Host push service yang dikenal. Endpoint subscription datang dari browser
 * pengguna, jadi tanpa allowlist server bisa dipaksa POST ke alamat internal
 * (SSRF, mis. metadata cloud 169.254.169.254). Hanya HTTPS ke host ini yang
 * boleh; IP literal, localhost, dan host asing selalu ditolak.
 */
const ALLOWED_PUSH_HOSTS = new Set([
	'fcm.googleapis.com',
	'updates.push.services.mozilla.com',
	'web.push.apple.com'
]);

export function isAllowedPushEndpoint(endpoint: string): boolean {
	let url: URL;
	try {
		url = new URL(endpoint);
	} catch {
		return false;
	}
	if (url.protocol !== 'https:') return false;
	if (url.username || url.password) return false;
	if (url.port && url.port !== '443') return false;
	const host = url.hostname.toLowerCase();
	if (ALLOWED_PUSH_HOSTS.has(host)) return true;
	// Windows Notification Service: sub-domain per wilayah.
	return host === 'notify.windows.com' || host.endsWith('.notify.windows.com');
}

export const PUSH_FETCH_TIMEOUT_MS = 10_000;

export type PushSendResult =
	{ ok: true; status: number } | { ok: false; status: number | null; error: string; gone: boolean };

export async function sendWebPush(
	subscription: PushSubscriptionKeys,
	payload: string,
	keys: VapidKeys,
	fetchFn: FetchFn = fetch,
	timeoutMs: number = PUSH_FETCH_TIMEOUT_MS
): Promise<PushSendResult> {
	if (!isAllowedPushEndpoint(subscription.endpoint)) {
		// Endpoint di luar allowlist tidak pernah di-fetch; anggap subscription
		// mati agar outbox membersihkannya.
		return {
			ok: false,
			status: null,
			error: 'Endpoint push tidak diizinkan.',
			gone: true
		};
	}
	try {
		const body = await encryptPushPayload(subscription, encoder.encode(payload));
		const response = await fetchFn(subscription.endpoint, {
			method: 'POST',
			// Redirect tidak diikuti: tujuan redirect bisa keluar allowlist.
			redirect: 'manual',
			signal: AbortSignal.timeout(timeoutMs),
			headers: {
				Authorization: await vapidAuthorization(subscription.endpoint, keys),
				'Content-Encoding': 'aes128gcm',
				'Content-Type': 'application/octet-stream',
				TTL: '86400',
				Urgency: 'high'
			},
			body: body as BufferSource
		});
		if (response.ok) return { ok: true, status: response.status };
		return {
			ok: false,
			status: response.status,
			error: `Push service menjawab ${response.status}`,
			gone: response.status === 404 || response.status === 410
		};
	} catch (error) {
		return {
			ok: false,
			status: null,
			error: error instanceof Error ? error.message : 'Gagal mengirim push',
			gone: false
		};
	}
}
