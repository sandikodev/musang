import { and, eq } from 'drizzle-orm';
import * as v from 'valibot';
import {
	derivePairingSecret,
	parsePairingToken,
	sha256Hex,
	timestampFresh,
	timingSafeEqualHex,
	verifyCheckinSignature
} from '#lib/domain/pairing';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';
import { configuredAlertChannels, evaluateAlerts } from './alerts';
import { listProfiles } from './profiles';

export const CheckinPayloadSchema = v.object({
	version: v.literal(1),
	usedPercent: v.pipe(v.number(), v.minValue(0), v.maxValue(100)),
	resetAt: v.optional(v.nullable(v.pipe(v.string(), v.isoTimestamp()))),
	status: v.optional(v.picklist(['siap', 'sibuk', 'istirahat', 'bermasalah']), 'siap'),
	currentTask: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(200)))),
	recordedAt: v.optional(v.pipe(v.string(), v.isoTimestamp()))
});

export type CheckinPayload = v.InferOutput<typeof CheckinPayloadSchema>;

export type CheckinResult =
	| { ok: true; duplicate: boolean; profileEmail: string }
	| { ok: false; status: number; error: string };

export interface CheckinRequest {
	authorization: string | null;
	timestamp: string | null;
	nonce: string | null;
	idempotencyKey: string | null;
	signature: string | null;
	rawBody: string;
}

/**
 * Check-in berpasangan: token scope tunggal per profil, tanda tangan HMAC,
 * timestamp segar, nonce anti-replay, dan idempotency-key. Password/cookie
 * muse.ai tidak pernah diterima maupun disimpan di jalur ini.
 */
export async function handleCheckin(
	db: Db,
	request: CheckinRequest,
	now = Date.now()
): Promise<CheckinResult> {
	const bearer = request.authorization?.replace(/^Bearer\s+/i, '') ?? '';
	const parsedToken = parsePairingToken(bearer);
	if (!parsedToken) return { ok: false, status: 401, error: 'Token pairing tidak valid.' };
	if (!request.timestamp || !request.nonce || !request.idempotencyKey || !request.signature) {
		return { ok: false, status: 400, error: 'Header tanda tangan tidak lengkap.' };
	}
	if (!timestampFresh(request.timestamp, now)) {
		return { ok: false, status: 401, error: 'Timestamp check-in basi atau melenceng.' };
	}

	const tokenRows = await db
		.select()
		.from(schema.pairingTokens)
		.where(eq(schema.pairingTokens.id, parsedToken.tokenId))
		.limit(1);
	const token = tokenRows[0];
	if (!token || token.revokedAt || (token.expiresAt && token.expiresAt.getTime() < now)) {
		return { ok: false, status: 401, error: 'Token pairing tidak dikenal atau sudah dicabut.' };
	}
	const expectedSecret = await derivePairingSecret(env().PAIRING_MASTER_SECRET, token.id);
	const secretOk = timingSafeEqualHex(await sha256Hex(parsedToken.secret), token.tokenHash);
	const derivedOk = timingSafeEqualHex(parsedToken.secret, expectedSecret);
	if (!secretOk || !derivedOk)
		return { ok: false, status: 401, error: 'Token pairing tidak valid.' };

	const signatureOk = await verifyCheckinSignature(
		parsedToken.secret,
		{
			timestamp: request.timestamp,
			nonce: request.nonce,
			idempotencyKey: request.idempotencyKey,
			rawBody: request.rawBody
		},
		request.signature
	);
	if (!signatureOk) return { ok: false, status: 401, error: 'Tanda tangan check-in tidak valid.' };

	let payload: CheckinPayload;
	try {
		payload = v.parse(CheckinPayloadSchema, JSON.parse(request.rawBody));
	} catch {
		return { ok: false, status: 422, error: 'Payload check-in tidak sesuai skema versi 1.' };
	}

	const profileRows = await db
		.select()
		.from(schema.monitoredProfiles)
		.where(eq(schema.monitoredProfiles.id, token.profileId))
		.limit(1);
	const profile = profileRows[0];
	if (!profile) return { ok: false, status: 404, error: 'Profil tidak ditemukan.' };

	const duplicate = await db
		.select()
		.from(schema.checkins)
		.where(
			and(
				eq(schema.checkins.profileId, profile.id),
				eq(schema.checkins.idempotencyKey, request.idempotencyKey)
			)
		)
		.limit(1);
	if (duplicate[0]) return { ok: true, duplicate: true, profileEmail: profile.email };

	const replay = await db
		.select()
		.from(schema.checkins)
		.where(
			and(eq(schema.checkins.pairingTokenId, token.id), eq(schema.checkins.nonce, request.nonce))
		)
		.limit(1);
	if (replay[0]) return { ok: false, status: 409, error: 'Nonce sudah dipakai (replay ditolak).' };

	const recordedAt = payload.recordedAt ? new Date(payload.recordedAt) : new Date(now);
	const resetAt = payload.resetAt ? new Date(payload.resetAt) : null;
	const checkinId = crypto.randomUUID();
	await db.insert(schema.checkins).values({
		id: checkinId,
		profileId: profile.id,
		pairingTokenId: token.id,
		idempotencyKey: request.idempotencyKey,
		nonce: request.nonce,
		schemaVersion: payload.version,
		usedPercent: payload.usedPercent,
		resetAt,
		status: payload.status,
		currentTask: payload.currentTask ?? null,
		source: 'webhook',
		recordedAt,
		receivedAt: new Date(now)
	});
	await db.insert(schema.quotaSnapshots).values({
		id: crypto.randomUUID(),
		profileId: profile.id,
		checkinId,
		usedPercent: payload.usedPercent,
		resetAt,
		source: 'webhook',
		recordedAt
	});
	await db
		.update(schema.monitoredProfiles)
		.set({
			status: payload.status,
			currentTask: payload.currentTask ?? null,
			lastSeenAt: new Date(now),
			updatedAt: new Date(now)
		})
		.where(eq(schema.monitoredProfiles.id, profile.id));
	await db
		.update(schema.pairingTokens)
		.set({ lastUsedAt: new Date(now) })
		.where(eq(schema.pairingTokens.id, token.id));
	await db.insert(schema.activityEvents).values({
		id: crypto.randomUUID(),
		profileId: profile.id,
		kind: 'checkin',
		message: `Check-in ${profile.label}: kuota terpakai ${payload.usedPercent}%.`,
		source: 'webhook',
		createdAt: new Date(now)
	});

	const profiles = await listProfiles(db, { id: 'system', role: 'admin' }, now);
	await evaluateAlerts(db, profiles, now, configuredAlertChannels());
	return { ok: true, duplicate: false, profileEmail: profile.email };
}
