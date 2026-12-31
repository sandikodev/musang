import { sha256Hex, timingSafeEqualHex } from '@musang/core/pairing';
import type { SurfaceStatus } from '@musang/core/surface';
import { summarizeSurfaceStatus } from '@musang/core/surface';
import type { Db } from '../db';
import { listProfiles } from './profiles';

/**
 * API read-only untuk permukaan CLI/MCP (ADR 0008). Token bearer khusus
 * permukaan dari env MUSANG_SURFACE_TOKEN, terpisah dari sesi GUI dan
 * token pairing check-in. Tanpa token terkonfigurasi endpoint menolak:
 * permukaan tidak pernah terbuka publik secara diam-diam.
 */
export type SurfaceAuth = 'ok' | 'not-configured' | 'unauthorized';

export async function authorizeSurface(
	authorization: string | null,
	configuredToken: string | undefined
): Promise<SurfaceAuth> {
	if (!configuredToken) return 'not-configured';
	const match = /^Bearer\s+(.+)$/i.exec(authorization ?? '');
	if (!match?.[1]) return 'unauthorized';
	// Bandingkan hash agar panjang token tidak bocor lewat waktu respons.
	const [given, expected] = await Promise.all([
		sha256Hex(match[1].trim()),
		sha256Hex(configuredToken)
	]);
	return timingSafeEqualHex(given, expected) ? 'ok' : 'unauthorized';
}

export async function surfaceStatus(db: Db, now = Date.now()): Promise<SurfaceStatus> {
	// Token permukaan adalah kredensial pemilik instance: ia melihat semua
	// profil seperti admin, tetapi hanya ringkasan tanpa email penuh.
	const profiles = await listProfiles(db, { id: 'surface', role: 'admin' }, now);
	return summarizeSurfaceStatus(profiles, now);
}
