import { describe, expect, test } from 'bun:test';
import {
	base64UrlDecode,
	base64UrlEncode,
	encryptPushPayload,
	generateVapidKeys,
	sendWebPush,
	vapidAuthorization
} from './web-push';

async function subscriptionKeys() {
	const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
		'deriveBits'
	]);
	const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
	return {
		pair,
		subscription: {
			endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
			p256dh: base64UrlEncode(publicRaw),
			auth: base64UrlEncode(crypto.getRandomValues(new Uint8Array(16)))
		}
	};
}

describe('Web Push RFC 8291/8292', () => {
	test('enkripsi aes128gcm menghasilkan header salt/rs/keyid dan ciphertext', async () => {
		const { subscription } = await subscriptionKeys();
		const plaintext = new TextEncoder().encode('{"title":"Uji"}');
		const body = await encryptPushPayload(subscription, plaintext);
		// salt 16 + rs 4 + idlen 1 + kunci publik ephemeral 65 + ciphertext+tag
		expect(body.length).toBe(21 + 65 + plaintext.length + 1 + 16);
		expect(new DataView(body.buffer, body.byteOffset).getUint32(16, false)).toBe(4096);
		expect(body[20]).toBe(65);
		expect(body[21]).toBe(0x04);
	});

	test('VAPID JWT ES256 dapat diverifikasi dengan kunci publik', async () => {
		const keys = await generateVapidKeys();
		const header = await vapidAuthorization('https://fcm.googleapis.com/x', {
			...keys,
			subject: 'mailto:admin@contoh.id'
		});
		expect(header.startsWith('vapid t=')).toBe(true);
		expect(header.endsWith(`, k=${keys.publicKey}`)).toBe(true);
		const jwt = header.slice('vapid t='.length, header.indexOf(', k='));
		const [head, payload, signature] = jwt.split('.');
		const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload ?? ''))) as {
			aud: string;
			sub: string;
		};
		expect(claims.aud).toBe('https://fcm.googleapis.com');
		expect(claims.sub).toBe('mailto:admin@contoh.id');
		const publicRaw = base64UrlDecode(keys.publicKey);
		const publicKey = await crypto.subtle.importKey(
			'raw',
			publicRaw as BufferSource,
			{ name: 'ECDSA', namedCurve: 'P-256' },
			false,
			['verify']
		);
		const valid = await crypto.subtle.verify(
			{ name: 'ECDSA', hash: 'SHA-256' },
			publicKey,
			base64UrlDecode(signature ?? '') as BufferSource,
			new TextEncoder().encode(`${head}.${payload}`) as BufferSource
		);
		expect(valid).toBe(true);
	});

	test('sendWebPush menandai 410 sebagai gone dan sukses sebagai ok', async () => {
		const { subscription } = await subscriptionKeys();
		const keys = { ...(await generateVapidKeys()), subject: 'mailto:admin@contoh.id' };
		const gone = await sendWebPush(
			subscription,
			'halo',
			keys,
			async () => new Response(null, { status: 410 })
		);
		expect(gone).toEqual({
			ok: false,
			status: 410,
			error: 'Push service menjawab 410',
			gone: true
		});
		let seenEncoding = '';
		const ok = await sendWebPush(subscription, 'halo', keys, async (_url, init) => {
			seenEncoding = new Headers(init?.headers).get('content-encoding') ?? '';
			return new Response(null, { status: 201 });
		});
		expect(ok.ok).toBe(true);
		expect(seenEncoding).toBe('aes128gcm');
	});
});
