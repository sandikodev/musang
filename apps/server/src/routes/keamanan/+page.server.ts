import { fail, redirect } from '@sveltejs/kit';
import { getSecurityPageData, totpQrSvg } from '#lib/server/application/account-security';
import { getDb } from '#lib/server/application/runtime';
import { auth } from '#lib/server/auth';
import { forwardSetCookies } from '#lib/server/cookies';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	if (!locals.user) redirect(303, '/login');
	setHeaders({ 'cache-control': 'no-store' });
	return getSecurityPageData(getDb(), locals.user);
};

export const actions: Actions = {
	'totp-mulai': async ({ locals, request, cookies, setHeaders }) => {
		if (!locals.user) redirect(303, '/login');
		setHeaders({ 'cache-control': 'no-store' });
		const form = await request.formData();
		const password = String(form.get('password') ?? '');
		const response = await auth().api.enableTwoFactor({
			body: { password },
			headers: request.headers,
			asResponse: true
		});
		if (!response.ok) return fail(401, { error: 'Kata sandi salah.' });
		forwardSetCookies(cookies, response.headers);
		const body = (await response.json().catch(() => null)) as {
			totpURI?: string;
			backupCodes?: string[];
		} | null;
		if (!body?.totpURI) return fail(500, { error: 'Gagal menyiapkan TOTP. Coba lagi.' });
		return {
			totpUri: body.totpURI,
			qrSvg: totpQrSvg(body.totpURI),
			backupCodes: body.backupCodes ?? []
		};
	}
};
