import { fail, redirect } from '@sveltejs/kit';
import { hasAnyUser } from '#lib/server/application/auth-claims';
import { getDb } from '#lib/server/application/runtime';
import { auth } from '#lib/server/auth';
import { forwardSetCookies, withHeaders } from '#lib/server/cookies';
import { env } from '#lib/server/env';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	if (await hasAnyUser(getDb())) redirect(303, '/login');
	return { setupTokenRequired: Boolean(env().SETUP_TOKEN) };
};

export const actions: Actions = {
	default: async ({ request, cookies, setHeaders }) => {
		setHeaders({ 'cache-control': 'no-store' });
		if (await hasAnyUser(getDb()))
			return fail(403, { error: 'Pemilik sudah dibuat. Masuk lewat halaman login.' });
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		const email = String(form.get('email') ?? '');
		const password = String(form.get('password') ?? '');
		const setupToken = String(form.get('setupToken') ?? '');
		const response = await auth().api.signUpEmail({
			body: { name, email, password },
			headers: withHeaders(request.headers, { 'x-setup-token': setupToken }),
			asResponse: true
		});
		if (!response.ok) {
			return fail(403, {
				error: env().SETUP_TOKEN
					? 'Setup ditolak. Periksa token setup dan kata sandi (minimal 12 karakter).'
					: 'Setup ditolak. Periksa email dan kata sandi (minimal 12 karakter).'
			});
		}
		forwardSetCookies(cookies, response.headers);
		redirect(303, '/');
	}
};
