import { json } from '@sveltejs/kit';
import { ackHandoff, BridgeError } from '#lib/server/application/bridge';
import {
	bridgeFailure,
	headers,
	readJson,
	requireBridge
} from '#lib/server/application/bridge-http';
import { getDb } from '#lib/server/application/runtime';
import type { RequestHandler } from './$types';

/** Ack penerima tanpa mengubah status handoff. */
export const POST: RequestHandler = async ({ request, params }) => {
	const denied = await requireBridge(request);
	if (denied) return denied;
	try {
		const body = (await readJson(request)) as { profileId?: unknown };
		if (typeof body.profileId !== 'string' || !body.profileId) {
			throw new BridgeError(422, 'profileId wajib diisi.');
		}
		return json({ handoff: await ackHandoff(getDb(), params.id, body.profileId) }, { headers });
	} catch (cause) {
		return bridgeFailure(cause);
	}
};
