import { error, fail } from '@sveltejs/kit';
import {
	AdminError,
	addAccountsAdmin,
	adminOverview,
	createBulkInvitesAdmin,
	createInviteAdmin,
	createPairingTokenAdmin,
	grantProfileAccess,
	listInvites,
	listPairingTokens,
	listUsersAndAccess,
	requireAdmin,
	revokeInvite,
	revokePairingToken,
	revokeProfileAccess,
	rotatePairingToken
} from '#lib/server/application/admin';
import { getDb } from '#lib/server/application/runtime';
import { env } from '#lib/server/env';
import type { Actions, PageServerLoad } from './$types';

function actor(locals: App.Locals) {
	try {
		return requireAdmin(locals.user);
	} catch (cause) {
		if (cause instanceof AdminError) error(cause.status, cause.message);
		throw cause;
	}
}

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	const admin = actor(locals);
	setHeaders({ 'cache-control': 'no-store' });
	const db = getDb();
	const [invites, tokens, usersAndAccess, overview] = await Promise.all([
		listInvites(db, admin),
		listPairingTokens(db, admin),
		listUsersAndAccess(db, admin),
		adminOverview(db, admin)
	]);
	return { invites, tokens, ...usersAndAccess, overview };
};

function guard<T>(run: () => Promise<T>) {
	return run().catch((cause: unknown) => {
		if (cause instanceof AdminError) return fail(cause.status, { error: cause.message });
		return fail(400, {
			error: cause instanceof Error ? cause.message : 'Permintaan tidak valid.'
		});
	});
}

export const actions: Actions = {
	'undangan-buat': async ({ locals, request, setHeaders }) => {
		const admin = actor(locals);
		setHeaders({ 'cache-control': 'no-store' });
		const form = await request.formData();
		return guard(async () => {
			const invite = await createInviteAdmin(
				getDb(),
				admin,
				String(form.get('email') ?? ''),
				String(form.get('role') ?? 'member')
			);
			return {
				notice: `Undangan untuk ${invite.email} berlaku 24 jam. Tautan ini hanya tampil sekali:`,
				secretOnce: `${env().BETTER_AUTH_URL}/undangan/${invite.token}`
			};
		});
	},
	'undangan-massal': async ({ locals, request, setHeaders }) => {
		const admin = actor(locals);
		setHeaders({ 'cache-control': 'no-store' });
		const form = await request.formData();
		return guard(async () => {
			const result = await createBulkInvitesAdmin(
				getDb(),
				admin,
				String(form.get('emails') ?? ''),
				String(form.get('role') ?? 'member')
			);
			const parts = [`Undangan dibuat: ${result.created.length} (berlaku 24 jam)`];
			if (result.skippedExistingUser.length > 0)
				parts.push(`sudah pengguna: ${result.skippedExistingUser.join(', ')}`);
			if (result.skippedActiveInvite.length > 0)
				parts.push(`undangan masih aktif: ${result.skippedActiveInvite.join(', ')}`);
			if (result.duplicates.length > 0)
				parts.push(`duplikat dilewati: ${result.duplicates.join(', ')}`);
			if (result.invalid.length > 0) parts.push(`tidak valid: ${result.invalid.join(', ')}`);
			const links = result.created
				.map((invite) => `${invite.email} ${env().BETTER_AUTH_URL}/undangan/${invite.token}`)
				.join('\n');
			return {
				notice: `${parts.join(' · ')}.${links ? ' Tautan berikut hanya tampil sekali:' : ''}`,
				secretOnce: links || undefined
			};
		});
	},
	'undangan-cabut': async ({ locals, request }) => {
		const admin = actor(locals);
		const form = await request.formData();
		return guard(async () => {
			const revoked = await revokeInvite(getDb(), admin, String(form.get('id') ?? ''));
			return { notice: revoked ? 'Undangan dicabut.' : 'Undangan sudah tidak aktif.' };
		});
	},
	'token-buat': async ({ locals, request, setHeaders }) => {
		const admin = actor(locals);
		setHeaders({ 'cache-control': 'no-store' });
		const form = await request.formData();
		return guard(async () => {
			const created = await createPairingTokenAdmin(
				getDb(),
				admin,
				String(form.get('profileId') ?? '')
			);
			return {
				notice: `Token pairing ${created.profileEmail} — tampil sekali, simpan di tempat aman. Pakai sebagai Bearer token POST /api/checkin dengan tanda tangan HMAC (lihat README).`,
				secretOnce: created.token
			};
		});
	},
	'token-rotasi': async ({ locals, request, setHeaders }) => {
		const admin = actor(locals);
		setHeaders({ 'cache-control': 'no-store' });
		const form = await request.formData();
		return guard(async () => {
			const rotated = await rotatePairingToken(getDb(), admin, String(form.get('profileId') ?? ''));
			return {
				notice: `Token ${rotated.profileEmail} dirotasi (${rotated.revoked} token lama dicabut). Token baru tampil sekali:`,
				secretOnce: rotated.token
			};
		});
	},
	'token-cabut': async ({ locals, request }) => {
		const admin = actor(locals);
		const form = await request.formData();
		return guard(async () => {
			const revoked = await revokePairingToken(getDb(), admin, String(form.get('id') ?? ''));
			return { notice: revoked ? 'Token dicabut.' : 'Token sudah tidak aktif.' };
		});
	},
	'akses-beri': async ({ locals, request }) => {
		const admin = actor(locals);
		const form = await request.formData();
		return guard(async () => {
			await grantProfileAccess(
				getDb(),
				admin,
				String(form.get('userId') ?? ''),
				String(form.get('profileId') ?? ''),
				String(form.get('role') ?? 'viewer')
			);
			return { notice: 'Akses profil diberikan.' };
		});
	},
	'akses-cabut': async ({ locals, request }) => {
		const admin = actor(locals);
		const form = await request.formData();
		return guard(async () => {
			const revoked = await revokeProfileAccess(
				getDb(),
				admin,
				String(form.get('userId') ?? ''),
				String(form.get('profileId') ?? '')
			);
			return { notice: revoked ? 'Akses profil dicabut.' : 'Akses itu sudah tidak ada.' };
		});
	},
	'akun-tambah': async ({ locals, request }) => {
		const admin = actor(locals);
		const form = await request.formData();
		return guard(async () => {
			const result = await addAccountsAdmin(getDb(), admin, String(form.get('emails') ?? ''));
			const parts = [`Ditambahkan: ${result.added.length}`, `sudah ada: ${result.existing.length}`];
			if (result.invalid.length > 0) parts.push(`tidak valid: ${result.invalid.join(', ')}`);
			return { notice: `${parts.join(' · ')}.` };
		});
	}
};
