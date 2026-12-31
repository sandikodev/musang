import { error, fail, redirect } from '@sveltejs/kit';
import { findUsableInvite } from '#lib/server/application/invites-tokens';
import { getDb } from '#lib/server/application/runtime';
import { auth } from '#lib/server/auth';
import { forwardSetCookies, withHeaders } from '#lib/server/cookies';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const invite = await findUsableInvite(getDb(), params.token);
	if (!invite) error(404, 'Undangan tidak valid atau sudah kedaluwarsa.');
	return { email: invite.email };
};

export const actions: Actions = {
	default: async ({ request, cookies, params, setHeaders }) => {
		setHeaders({ 'cache-control': 'no-store' });
		const invite = await findUsableInvite(getDb(), params.token);
		if (!invite) return fail(404, { error: 'Undangan tidak valid atau sudah kedaluwarsa.' });
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		const password = String(form.get('password') ?? '');
		const response = await auth().api.signUpEmail({
			body: { name, email: invite.email, password },
			headers: withHeaders(request.headers, { 'x-invite-token': params.token }),
			asResponse: true
		});
		if (!response.ok)
			return fail(403, { error: 'Pendaftaran ditolak. Kata sandi minimal 12 karakter.' });
		forwardSetCookies(cookies, response.headers);
		redirect(303, '/');
	}
};
