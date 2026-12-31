import {
	derivePairingSecret,
	parsePairingToken,
	sha256Hex,
	timestampFresh,
	timingSafeEqualHex,
	verifyCheckinSignature
} from '@musang/core/pairing';
import { and, eq } from 'drizzle-orm';
import * as v from 'valibot';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';
import { evaluateAlerts } from './alerts';
import { listProfiles } from './profiles';
import { configuredAlertChannels } from './shared';

export const CheckinPayloadSchema = v.object({
	version: v.literal(1),
	usedPercent: v.pipe(v.number(), v.minValue(0), v.maxValue(100)),
	// Opsional sejak payload v1: meter additional tokens terpisah.
	additionalUsedPercent: v.optional(v.nullable(v.pipe(v.number(), v.minValue(0), v.maxValue(100)))),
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
	if (
		request.nonce.length > 128 ||
		request.idempotencyKey.length > 128 ||
		request.signature.length > 128
	) {
		return { ok: false, status: 400, error: 'Header tanda tangan terlalu panjang.' };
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
	if (token.scope !== 'checkin:write') {
		return { ok: false, status: 401, error: 'Scope token pairing tidak mengizinkan check-in.' };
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

	const recordedAt = payload.recordedAt ? new Date(payload.recordedAt) : new Date(now);
	// recordedAt hanya boleh sedikit di masa depan (selisih jam) dan tidak
	// terlalu lama, agar snapshot tidak bisa mengarang umur data.
	if (
		recordedAt.getTime() > now + 5 * 60 * 1000 ||
		recordedAt.getTime() < now - 7 * 24 * 60 * 60 * 1000
	) {
		return { ok: false, status: 422, error: 'recordedAt di luar rentang yang diterima.' };
	}
	const resetAt = payload.resetAt ? new Date(payload.resetAt) : null;
	const checkinId = crypto.randomUUID();

	// Semua write inti dalam satu transaksi SQLite sinkron: gagal di tengah
	// berarti tidak ada parsial, dan retry idempoten yang sama bisa sukses.
	// Insert checkin memakai onConflictDoNothing + returning agar race
	// duplikat/replay diputuskan index unik, bukan baca-lalu-tulis.
	type TxOutcome = 'inserted' | 'duplicate' | 'replay';
	let outcome: TxOutcome;
	try {
		outcome = db.transaction((tx): TxOutcome => {
			const inserted = tx
				.insert(schema.checkins)
				.values({
					id: checkinId,
					profileId: profile.id,
					pairingTokenId: token.id,
					idempotencyKey: request.idempotencyKey as string,
					nonce: request.nonce as string,
					schemaVersion: payload.version,
					usedPercent: payload.usedPercent,
					additionalUsedPercent: payload.additionalUsedPercent ?? null,
					resetAt,
					status: payload.status,
					currentTask: payload.currentTask ?? null,
					source: 'webhook',
					recordedAt,
					receivedAt: new Date(now)
				})
				.onConflictDoNothing()
				.returning({ id: schema.checkins.id })
				.all();
			if (!inserted[0]) {
				const duplicate = tx
					.select({ id: schema.checkins.id })
					.from(schema.checkins)
					.where(
						and(
							eq(schema.checkins.profileId, profile.id),
							eq(schema.checkins.idempotencyKey, request.idempotencyKey as string)
						)
					)
					.limit(1)
					.all();
				return duplicate[0] ? 'duplicate' : 'replay';
			}
			tx.insert(schema.quotaSnapshots)
				.values({
					id: crypto.randomUUID(),
					profileId: profile.id,
					checkinId,
					usedPercent: payload.usedPercent,
					additionalUsedPercent: payload.additionalUsedPercent ?? null,
					resetAt,
					source: 'webhook',
					recordedAt
				})
				.run();
			tx.update(schema.monitoredProfiles)
				.set({
					status: payload.status,
					currentTask: payload.currentTask ?? null,
					lastSeenAt: new Date(now),
					updatedAt: new Date(now)
				})
				.where(eq(schema.monitoredProfiles.id, profile.id))
				.run();
			tx.update(schema.pairingTokens)
				.set({ lastUsedAt: new Date(now) })
				.where(eq(schema.pairingTokens.id, token.id))
				.run();
			tx.insert(schema.activityEvents)
				.values({
					id: crypto.randomUUID(),
					profileId: profile.id,
					kind: 'checkin',
					message: `Check-in ${profile.label}: kuota terpakai ${payload.usedPercent}%.`,
					source: 'webhook',
					createdAt: new Date(now)
				})
				.run();
			return 'inserted';
		});
	} catch {
		return { ok: false, status: 500, error: 'Check-in gagal disimpan. Coba lagi.' };
	}
	if (outcome === 'duplicate') return { ok: true, duplicate: true, profileEmail: profile.email };
	if (outcome === 'replay') {
		return { ok: false, status: 409, error: 'Nonce sudah dipakai (replay ditolak).' };
	}

	// Evaluasi alert di luar transaksi, setelah commit: kegagalannya tidak
	// boleh menggagalkan check-in yang sudah tersimpan (sweep berikutnya
	// akan menyelaraskan alert).
	try {
		const profiles = await listProfiles(db, { id: 'system', role: 'admin' }, now);
		await evaluateAlerts(db, profiles, now, configuredAlertChannels());
	} catch (error) {
		console.error('Evaluasi alert setelah check-in gagal:', error);
	}
	return { ok: true, duplicate: false, profileEmail: profile.email };
}
