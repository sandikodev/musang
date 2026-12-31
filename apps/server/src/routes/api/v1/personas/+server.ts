import { json } from '@sveltejs/kit';
import { listPersonas } from '#lib/server/application/bridge';
import { bridgeFailure, headers, requireBridge } from '#lib/server/application/bridge-http';
import { getDb } from '#lib/server/application/runtime';
import type { RequestHandler } from './$types';

/** Persona registry untuk CLI/MCP; token bridge, bukan cookie sesi. */
export const GET: RequestHandler = async ({ request }) => {
	const denied = await requireBridge(request);
	if (denied) return denied;
	try {
		return json({ version: 1, personas: await listPersonas(getDb()) }, { headers });
	} catch (cause) {
		return bridgeFailure(cause);
	}
};
