import { redirect } from '@sveltejs/kit';
import { auth } from '#lib/server/auth';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		await auth()
			.api.signOut({ headers: request.headers })
			.catch(() => null);
		for (const name of cookies.getAll().map((cookie) => cookie.name)) {
			cookies.delete(name, { path: '/' });
		}
		redirect(303, '/login');
	}
};
