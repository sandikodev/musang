import { fail, redirect } from '@sveltejs/kit';
import { hasAnyUser } from '#lib/server/application/auth-claims';
import { getDb } from '#lib/server/application/runtime';
import { auth } from '#lib/server/auth';
import { forwardSetCookies, withHeaders } from '#lib/server/cookies';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	if (await hasAnyUser(getDb())) redirect(303, '/login');
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies, setHeaders }) => {
		setHeaders({ 'cache-control': 'no-store' });
		if (await hasAnyUser(getDb())) return fail(403, { error: 'Admin pertama sudah dibuat.' });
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
				error: 'Setup ditolak. Periksa token setup dan kata sandi (minimal 12 karakter).'
			});
		}
		forwardSetCookies(cookies, response.headers);
		redirect(303, '/');
	}
};
