import { fail, redirect } from '@sveltejs/kit';
import { auth } from '#lib/server/auth';
import { cookieHeaderFromSetCookie, forwardSetCookies, withHeaders } from '#lib/server/cookies';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	if (locals.user) redirect(303, '/');
	return {};
};

export const actions: Actions = {
	default: async ({ request, cookies, setHeaders }) => {
		setHeaders({ 'cache-control': 'no-store' });
		const form = await request.formData();
		const email = String(form.get('email') ?? '');
		const password = String(form.get('password') ?? '');
		const totp = String(form.get('totp') ?? '').trim();
		// Header request asli diteruskan agar rate limit/audit Better Auth
		// melihat IP (x-forwarded-for) dan user-agent yang sebenarnya.
		const response = await auth().api.signInEmail({
			body: { email, password },
			headers: request.headers,
			asResponse: true
		});
		if (!response.ok) return fail(401, { error: 'Email atau kata sandi salah.' });
		const body = (await response
			.clone()
			.json()
			.catch(() => null)) as {
			twoFactorRedirect?: boolean;
		} | null;
		forwardSetCookies(cookies, response.headers);
		if (body?.twoFactorRedirect) {
			if (!totp)
				return fail(401, {
					error: 'Masukkan kode TOTP dari aplikasi autentikator.',
					needTotp: true
				});
			const cookieHeader = cookieHeaderFromSetCookie(response.headers);
			const verify = await auth().api.verifyTOTP({
				body: { code: totp },
				headers: withHeaders(request.headers, { cookie: cookieHeader }),
				asResponse: true
			});
			if (!verify.ok) return fail(401, { error: 'Kode TOTP salah.', needTotp: true });
			forwardSetCookies(cookies, verify.headers);
		}
		redirect(303, '/');
	}
};
