import type { Cookies } from '@sveltejs/kit';

/** Meneruskan cookie sesi Better Auth ke respons SvelteKit. */
export function forwardSetCookies(cookies: Cookies, headers: Headers): void {
	const raw = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
	for (const line of raw) {
		const [pair, ...attributes] = line.split(';').map((part) => part.trim());
		if (!pair) continue;
		const eq = pair.indexOf('=');
		if (eq < 0) continue;
		const name = pair.slice(0, eq);
		const value = decodeURIComponent(pair.slice(eq + 1));
		const options: Parameters<Cookies['set']>[2] = { path: '/', httpOnly: true, sameSite: 'lax' };
		for (const attribute of attributes) {
			const [key, val] = attribute.split('=').map((part) => part.trim().toLowerCase());
			if (key === 'path' && val) options.path = val;
			if (key === 'max-age' && val) options.maxAge = Number(val);
			if (key === 'secure') options.secure = true;
			if (key === 'samesite' && (val === 'lax' || val === 'strict' || val === 'none')) {
				options.sameSite = val;
			}
		}
		cookies.set(name, value, options);
	}
}

/** Mengubah header set-cookie respons menjadi header cookie untuk panggilan berikutnya. */
export function cookieHeaderFromSetCookie(headers: Headers): string {
	const raw = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
	return raw
		.map((line) => line.split(';')[0]?.trim() ?? '')
		.filter(Boolean)
		.join('; ');
}

/**
 * Menggabungkan header request asli (IP dari x-forwarded-for, user-agent —
 * dibutuhkan rate limit/audit Better Auth) dengan override khusus panggilan
 * (cookie sesi hasil sign-in, token setup/undangan). Override menang.
 */
export function withHeaders(base: Headers, overrides: Record<string, string>): Headers {
	const merged = new Headers(base);
	for (const [name, value] of Object.entries(overrides)) merged.set(name, value);
	return merged;
}
