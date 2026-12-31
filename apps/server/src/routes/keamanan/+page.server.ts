import { fail, redirect } from '@sveltejs/kit';
import {
	getSecurityPageData,
	isTwoFactorEnabled,
	totpEnableFailure,
	totpQrSvg
} from '#lib/server/application/account-security';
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
		// Guard: TOTP yang sudah aktif tidak dimulai ulang (secret/backup
		// codes baru tidak boleh diterbitkan diam-diam).
		if (await isTwoFactorEnabled(getDb(), locals.user.id)) {
			const failure = totpEnableFailure('TOTP_ALREADY_ENABLED');
			return fail(failure.status, { error: failure.error });
		}
		const form = await request.formData();
		const password = String(form.get('password') ?? '');
		const response = await auth().api.enableTwoFactor({
			body: { password },
			headers: request.headers,
			asResponse: true
		});
		if (!response.ok) {
			const failureBody = (await response.json().catch(() => null)) as {
				code?: string;
			} | null;
			const failure = totpEnableFailure(failureBody?.code ?? null);
			return fail(failure.status, { error: failure.error });
		}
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
