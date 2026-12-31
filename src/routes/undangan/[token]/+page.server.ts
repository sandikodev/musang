import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { sha256Hex } from '#lib/domain/pairing';
import { auth } from '#lib/server/auth';
import { forwardSetCookies } from '#lib/server/cookies';
import { getDb } from '#lib/server/db';
import * as schema from '#lib/server/schema';
import type { Actions, PageServerLoad } from './$types';

async function findInvite(token: string) {
	const rows = await getDb()
		.select()
		.from(schema.invites)
		.where(eq(schema.invites.tokenHash, await sha256Hex(token)))
		.limit(1);
	const invite = rows[0];
	if (!invite || invite.usedAt || invite.expiresAt.getTime() < Date.now()) return null;
	return invite;
}

export const load: PageServerLoad = async ({ params }) => {
	const invite = await findInvite(params.token);
	if (!invite) error(404, 'Undangan tidak valid atau sudah kedaluwarsa.');
	return { email: invite.email };
};

export const actions: Actions = {
	default: async ({ request, cookies, params }) => {
		const invite = await findInvite(params.token);
		if (!invite) return fail(404, { error: 'Undangan tidak valid atau sudah kedaluwarsa.' });
		const form = await request.formData();
		const name = String(form.get('name') ?? '');
		const password = String(form.get('password') ?? '');
		const response = await auth().api.signUpEmail({
			body: { name, email: invite.email, password },
			headers: new Headers({ 'x-invite-token': params.token }),
			asResponse: true
		});
		if (!response.ok)
			return fail(403, { error: 'Pendaftaran ditolak. Kata sandi minimal 12 karakter.' });
		forwardSetCookies(cookies, response.headers);
		redirect(303, '/');
	}
};
