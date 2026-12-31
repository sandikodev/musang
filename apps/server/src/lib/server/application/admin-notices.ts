import type { BulkInviteResult } from './admin';

/**
 * Teks pemberitahuan hasil aksi admin. Formatan murni di lapisan
 * application agar route admin hanya meneruskan form dan hasil;
 * token/tautan sekali tampil tidak pernah disimpan di sini.
 */
export function bulkInviteNotice(
	result: BulkInviteResult,
	inviteLink: (token: string) => string
): { notice: string; secretOnce: string | undefined } {
	const parts = [`Undangan dibuat: ${result.created.length} (berlaku 24 jam)`];
	if (result.skippedExistingUser.length > 0)
		parts.push(`sudah pengguna: ${result.skippedExistingUser.join(', ')}`);
	if (result.skippedActiveInvite.length > 0)
		parts.push(`undangan masih aktif: ${result.skippedActiveInvite.join(', ')}`);
	if (result.duplicates.length > 0)
		parts.push(`duplikat dilewati: ${result.duplicates.join(', ')}`);
	if (result.invalid.length > 0) parts.push(`tidak valid: ${result.invalid.join(', ')}`);
	const links = result.created
		.map((invite) => `${invite.email} ${inviteLink(invite.token)}`)
		.join('\n');
	return {
		notice: `${parts.join(' · ')}.${links ? ' Tautan berikut hanya tampil sekali:' : ''}`,
		secretOnce: links || undefined
	};
}

export function addAccountsNotice(result: {
	added: string[];
	existing: string[];
	invalid: string[];
}): string {
	const parts = [`Ditambahkan: ${result.added.length}`, `sudah ada: ${result.existing.length}`];
	if (result.invalid.length > 0) parts.push(`tidak valid: ${result.invalid.join(', ')}`);
	return `${parts.join(' · ')}.`;
}
