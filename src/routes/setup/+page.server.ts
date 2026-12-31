import { fail, redirect } from '@sveltejs/kit';
import { count } from 'drizzle-orm';
import { auth } from '#lib/server/auth';
import { forwardSetCookies } from '#lib/server/cookies';
import { getDb } from '#lib/server/db';
import * as schema from '#lib/server/schema';
import type { Actions, PageServerLoad } from './$types';

async function hasUsers(): Promise<boolean> {
	const rows = await getDb().select({ value: count() }).from(schema.user);
	return (rows[0]?.value ?? 0) > 0;
}

export const load: PageServerLoad = async () => {
	if (await hasUsers()) redirect(303, '/login');
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		if (await hasUsers()) return fail(403, { error: 'Admin pertama sudah dibuat.' });
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		const email = String(form.get('email') ?? '');
		const password = String(form.get('password') ?? '');
		const setupToken = String(form.get('setupToken') ?? '');
		const response = await auth().api.signUpEmail({
			body: { name, email, password },
			headers: new Headers({ 'x-setup-token': setupToken }),
			asResponse: true
		});
		if (!response.ok) {
			return fail(403, {
				error: 'Setup ditolak. Periksa token setup dan kata sandi (minimal 12 karakter).'
			});
		}
		forwardSetCookies(cookies, response.headers);
		redirect(303, '/');
	}
};
