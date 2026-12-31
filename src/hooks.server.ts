import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { auth } from '#lib/server/auth';
import { building } from '$app/env';

const PUBLIC_PREFIXES = [
	'/login',
	'/setup',
	'/undangan',
	'/api/auth',
	'/api/checkin',
	'/healthz',
	'/readyz'
];

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = null;
	if (!building) {
		const session = await auth().api.getSession({ headers: event.request.headers });
		if (session?.user) {
			event.locals.user = {
				id: session.user.id,
				email: session.user.email,
				name: session.user.name,
				role: (session.user as { role?: string }).role ?? 'member'
			};
		}
		const path = event.url.pathname;
		const isPublic = PUBLIC_PREFIXES.some(
			(prefix) => path === prefix || path.startsWith(`${prefix}/`)
		);
		if (!isPublic && !event.locals.user) {
			redirect(303, '/login');
		}
	}
	return svelteKitHandler({ auth: auth(), event, resolve, building });
};
