import type { Handle } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { auth } from '#lib/server/auth';
import {
	applySecurityHeaders,
	isPublicPath,
	securityRedirectResponse,
	shouldSkipSessionLookup
} from '#lib/server/http-security';
import { building } from '$app/env';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = null;
	if (!building) {
		const path = event.url.pathname;
		// Health check, check-in pairing, dan robots.txt tidak butuh sesi:
		// jangan sentuh tabel sesi untuk jalur itu.
		if (!shouldSkipSessionLookup(path)) {
			try {
				const session = await auth().api.getSession({ headers: event.request.headers });
				if (session?.user) {
					event.locals.user = {
						id: session.user.id,
						email: session.user.email,
						name: session.user.name,
						role: (session.user as { role?: string }).role ?? 'member'
					};
				}
			} catch (error) {
				// Kegagalan lookup sesi eksplisit di log dan diperlakukan sebagai
				// belum masuk (halaman privat mengalihkan ke /login), bukan 500
				// untuk semua halaman termasuk yang publik.
				console.error('Lookup sesi gagal:', error);
				event.locals.user = null;
			}
		}
		if (!isPublicPath(path) && !event.locals.user) {
			// Kembalikan respons langsung (bukan lempar redirect) agar header
			// keamanan ikut pada respons 303 ini.
			return securityRedirectResponse('/login');
		}
	}
	const response = await svelteKitHandler({ auth: auth(), event, resolve, building });
	applySecurityHeaders(response.headers);
	return response;
};
