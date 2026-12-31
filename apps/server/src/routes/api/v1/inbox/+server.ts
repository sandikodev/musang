import { json } from '@sveltejs/kit';
import { BridgeError, listInbox, listOutbox } from '#lib/server/application/bridge';
import { bridgeFailure, headers, requireBridge } from '#lib/server/application/bridge-http';
import { getDb } from '#lib/server/application/runtime';
import type { RequestHandler } from './$types';

/** Inbox/outbox satu profil: ?profileId=...&box=inbox|outbox */
export const GET: RequestHandler = async ({ request, url }) => {
	const denied = await requireBridge(request);
	if (denied) return denied;
	try {
		const profileId = url.searchParams.get('profileId') ?? '';
		if (!profileId) throw new BridgeError(422, 'profileId wajib diisi.');
		const box = url.searchParams.get('box') ?? 'inbox';
		const items =
			box === 'outbox' ? await listOutbox(getDb(), profileId) : await listInbox(getDb(), profileId);
		return json({ version: 1, box, items, untrusted: true }, { headers });
	} catch (cause) {
		return bridgeFailure(cause);
	}
};
