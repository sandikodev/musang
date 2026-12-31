import { json } from '@sveltejs/kit';
import { transitionHandoffUseCase } from '#lib/server/application/bridge';
import {
	bridgeFailure,
	headers,
	readJson,
	requireBridge
} from '#lib/server/application/bridge-http';
import { getDb } from '#lib/server/application/runtime';
import type { RequestHandler } from './$types';

/** Transisi status handoff sesuai kontrak core dan lease penerima. */
export const POST: RequestHandler = async ({ request, params }) => {
	const denied = await requireBridge(request);
	if (denied) return denied;
	try {
		const handoff = await transitionHandoffUseCase(getDb(), params.id, await readJson(request));
		return json({ handoff }, { headers });
	} catch (cause) {
		return bridgeFailure(cause);
	}
};
