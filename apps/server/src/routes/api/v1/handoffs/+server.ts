import { json } from '@sveltejs/kit';
import { sendHandoff } from '#lib/server/application/bridge';
import {
	bridgeFailure,
	headers,
	readJson,
	requireBridge
} from '#lib/server/application/bridge-http';
import { getDb } from '#lib/server/application/runtime';
import type { RequestHandler } from './$types';

/** Kirim handoff antar-profil; isi adalah data tak tepercaya. */
export const POST: RequestHandler = async ({ request }) => {
	const denied = await requireBridge(request);
	if (denied) return denied;
	try {
		const result = await sendHandoff(getDb(), await readJson(request));
		return json(result, { status: result.duplicate ? 200 : 201, headers });
	} catch (cause) {
		return bridgeFailure(cause);
	}
};
