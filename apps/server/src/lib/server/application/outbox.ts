import { and, asc, eq, inArray, isNull, lte, or } from 'drizzle-orm';
import type { Db } from '../db';
import { env } from '../env';
import { type FetchFn, sendWebPush, type VapidKeys } from '../push/web-push';
import * as schema from '../schema';
import { alertRecipientUserIds } from './alerts';
import { setSetting } from './shared';

export interface OutboxDeps {
	fetchFn?: FetchFn;
	now?: number;
	limit?: number;
	maxAttempts?: number;
	/** Override untuk test; produksi membaca env. */
	vapid?: VapidKeys | null;
	telegramBotToken?: string | null;
	emailWebhook?: { url: string; token?: string } | null;
	/** Override untuk test; produksi 10 detik untuk semua fetch keluar. */
	fetchTimeoutMs?: number;
}

export interface OutboxResult {
	claimed: number;
	sent: number;
	failed: number;
	retried: number;
	expanded: number;
	removedSubscriptions: number;
	/** Delivery yang ditandai selesai tanpa kirim (alert resolved / placeholder kedaluwarsa). */
	skipped: number;
}

const CLAIM_STALE_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;
/** Placeholder push tanpa subscription: tunggu perangkat terdaftar, maks 24 jam. */
const PLACEHOLDER_TTL_MS = 24 * 60 * 60 * 1000;
const PLACEHOLDER_DEFER_MS = 15 * 60 * 1000;

function backoffMs(attempts: number): number {
	return Math.min(60 * 60 * 1000, 60 * 1000 * 2 ** Math.max(0, attempts - 1));
}

async function markSent(db: Db, id: string, claimToken: string, now: number): Promise<boolean> {
	const rows = await db
		.update(schema.alertDeliveries)
		.set({
			state: 'sent',
			sentAt: new Date(now),
			claimToken: null,
			claimedAt: null,
			lastError: null
		})
		.where(
			and(eq(schema.alertDeliveries.id, id), eq(schema.alertDeliveries.claimToken, claimToken))
		)
		.returning({ id: schema.alertDeliveries.id });
	return rows.length > 0;
}

async function markRetryOrFailed(
	db: Db,
	delivery: typeof schema.alertDeliveries.$inferSelect,
	claimToken: string,
	error: string,
	now: number,
	maxAttempts: number
): Promise<'retried' | 'failed'> {
	const attempts = delivery.attempts + 1;
	const terminal = attempts >= maxAttempts;
	await db
		.update(schema.alertDeliveries)
		.set({
			state: terminal ? 'failed' : 'pending',
			attempts,
			nextAttemptAt: terminal ? null : new Date(now + backoffMs(attempts)),
			lastError: error.slice(0, 300),
			claimToken: null,
			claimedAt: null
		})
		.where(
			and(
				eq(schema.alertDeliveries.id, delivery.id),
				eq(schema.alertDeliveries.claimToken, claimToken)
			)
		);
	return terminal ? 'failed' : 'retried';
}

/** Menandai delivery selesai tanpa kirim dan tanpa menghitung attempt. */
async function markSkipped(
	db: Db,
	id: string,
	claimToken: string,
	reason: string
): Promise<boolean> {
	const rows = await db
		.update(schema.alertDeliveries)
		.set({ state: 'skipped', lastError: reason.slice(0, 300), claimToken: null, claimedAt: null })
		.where(
			and(eq(schema.alertDeliveries.id, id), eq(schema.alertDeliveries.claimToken, claimToken))
		)
		.returning({ id: schema.alertDeliveries.id });
	return rows.length > 0;
}

/** Menunda delivery tanpa menghitung attempt (mis. menunggu subscription). */
async function deferDelivery(
	db: Db,
	id: string,
	claimToken: string,
	nextAttemptAt: number,
	reason: string
): Promise<void> {
	await db
		.update(schema.alertDeliveries)
		.set({
			state: 'pending',
			nextAttemptAt: new Date(nextAttemptAt),
			lastError: reason.slice(0, 300),
			claimToken: null,
			claimedAt: null
		})
		.where(
			and(eq(schema.alertDeliveries.id, id), eq(schema.alertDeliveries.claimToken, claimToken))
		);
}

async function expandPushDelivery(
	db: Db,
	delivery: typeof schema.alertDeliveries.$inferSelect,
	claimToken: string,
	now: number
): Promise<number> {
	const alert = (
		await db.select().from(schema.alerts).where(eq(schema.alerts.id, delivery.alertId)).limit(1)
	)[0];
	if (!alert) return 0;
	const recipientIds = delivery.recipientUserId
		? [delivery.recipientUserId]
		: await alertRecipientUserIds(db, alert.profileId);
	if (recipientIds.length === 0) return 0;
	const subscriptions = await db
		.select()
		.from(schema.pushSubscriptions)
		.where(inArray(schema.pushSubscriptions.userId, recipientIds));
	let created = 0;
	for (const subscription of subscriptions) {
		const rows = await db
			.insert(schema.alertDeliveries)
			.values({
				id: crypto.randomUUID(),
				alertId: delivery.alertId,
				channel: 'push',
				recipientUserId: subscription.userId,
				subscriptionId: subscription.id,
				target: subscription.endpoint,
				dedupeKey: `${delivery.alertId}:push:${subscription.id}`,
				state: 'pending',
				attempts: 0,
				nextAttemptAt: new Date(now),
				createdAt: new Date(now)
			})
			.onConflictDoNothing()
			.returning({ id: schema.alertDeliveries.id });
		created += rows.length;
	}
	if (subscriptions.length > 0) {
		// Baris induk selesai sebagai "diperluas"; anak-anaknya yang dikirim.
		await markSent(db, delivery.id, claimToken, now);
		return Math.max(created, subscriptions.length);
	}
	return created;
}

async function sendTelegram(
	chatId: string,
	text: string,
	fetchFn: FetchFn,
	tokenOverride?: string | null,
	timeoutMs: number = FETCH_TIMEOUT_MS
): Promise<{ ok: boolean; error: string }> {
	const token = tokenOverride === undefined ? env().TELEGRAM_BOT_TOKEN : tokenOverride;
	if (!token) return { ok: false, error: 'Telegram belum dikonfigurasi.' };
	try {
		const response = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
			method: 'POST',
			redirect: 'manual',
			signal: AbortSignal.timeout(timeoutMs),
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ chat_id: chatId, text })
		});
		return response.ok
			? { ok: true, error: '' }
			: { ok: false, error: `Telegram menjawab ${response.status}` };
	} catch (error) {
		return { ok: false, error: error instanceof Error ? error.message : 'Telegram gagal' };
	}
}

async function sendEmailWebhook(
	to: string,
	subject: string,
	text: string,
	fetchFn: FetchFn,
	configOverride?: { url: string; token?: string } | null,
	timeoutMs: number = FETCH_TIMEOUT_MS
): Promise<{ ok: boolean; error: string }> {
	const config =
		configOverride === undefined
			? env().EMAIL_WEBHOOK_URL
				? { url: env().EMAIL_WEBHOOK_URL as string, token: env().EMAIL_WEBHOOK_TOKEN }
				: null
			: configOverride;
	if (!config) return { ok: false, error: 'Email webhook belum dikonfigurasi.' };
	try {
		const response = await fetchFn(config.url, {
			method: 'POST',
			signal: AbortSignal.timeout(timeoutMs),
			headers: {
				'content-type': 'application/json',
				...(config.token ? { authorization: `Bearer ${config.token}` } : {})
			},
			body: JSON.stringify({ to, subject, text })
		});
		return response.ok
			? { ok: true, error: '' }
			: { ok: false, error: `Email webhook menjawab ${response.status}` };
	} catch (error) {
		return { ok: false, error: error instanceof Error ? error.message : 'Email gagal' };
	}
}

/**
 * Mengirim outbox yang jatuh tempo. Setiap baris diklaim atomik dengan
 * claim_token agar dua sweep bersamaan tidak mengirim dobel; kegagalan
 * di-retry dengan backoff eksponensial sampai maxAttempts.
 */
export async function processOutbox(db: Db, deps: OutboxDeps = {}): Promise<OutboxResult> {
	const fetchFn = deps.fetchFn ?? fetch;
	const now = deps.now ?? Date.now();
	const limit = deps.limit ?? 50;
	const maxAttempts = deps.maxAttempts ?? 5;
	const fetchTimeoutMs = deps.fetchTimeoutMs ?? FETCH_TIMEOUT_MS;
	const result: OutboxResult = {
		claimed: 0,
		sent: 0,
		failed: 0,
		retried: 0,
		expanded: 0,
		removedSubscriptions: 0,
		skipped: 0
	};
	const due = await db
		.select()
		.from(schema.alertDeliveries)
		.where(
			and(
				eq(schema.alertDeliveries.state, 'pending'),
				or(
					isNull(schema.alertDeliveries.nextAttemptAt),
					lte(schema.alertDeliveries.nextAttemptAt, new Date(now))
				),
				or(
					isNull(schema.alertDeliveries.claimedAt),
					lte(schema.alertDeliveries.claimedAt, new Date(now - CLAIM_STALE_MS))
				)
			)
		)
		.orderBy(asc(schema.alertDeliveries.createdAt))
		.limit(limit);

	for (const candidate of due) {
		const claimToken = crypto.randomUUID();
		const claimed = await db
			.update(schema.alertDeliveries)
			.set({ claimToken, claimedAt: new Date(now) })
			.where(
				and(
					eq(schema.alertDeliveries.id, candidate.id),
					eq(schema.alertDeliveries.state, 'pending'),
					or(
						isNull(schema.alertDeliveries.claimedAt),
						lte(schema.alertDeliveries.claimedAt, new Date(now - CLAIM_STALE_MS))
					)
				)
			)
			.returning();
		const delivery = claimed[0];
		if (!delivery) continue;
		result.claimed++;
		const alert = (
			await db.select().from(schema.alerts).where(eq(schema.alerts.id, delivery.alertId)).limit(1)
		)[0];
		if (!alert) {
			const outcome = await markRetryOrFailed(db, delivery, claimToken, 'Alert tidak ada.', now, 1);
			result[outcome]++;
			continue;
		}
		if (alert.state !== 'active') {
			// Alert sudah selesai sebelum terkirim: jangan kirim peringatan basi.
			if (await markSkipped(db, delivery.id, claimToken, 'Alert sudah selesai.')) {
				result.skipped++;
			}
			continue;
		}
		const text = alert.message;

		if (delivery.channel === 'push') {
			const config = env();
			const vapid =
				deps.vapid === undefined
					? config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY
						? {
								publicKey: config.VAPID_PUBLIC_KEY,
								privateKey: config.VAPID_PRIVATE_KEY,
								subject: config.VAPID_SUBJECT
							}
						: null
					: deps.vapid;
			if (!vapid) {
				const outcome = await markRetryOrFailed(
					db,
					delivery,
					claimToken,
					'VAPID belum dikonfigurasi.',
					now,
					maxAttempts
				);
				result[outcome]++;
				continue;
			}
			if (!delivery.subscriptionId) {
				const expanded = await expandPushDelivery(db, delivery, claimToken, now);
				if (expanded > 0 || delivery.target) {
					result.expanded += expanded;
					result.sent++;
					continue;
				}
				// Belum ada perangkat terdaftar: tunda tanpa menghitung attempt
				// (bukan kegagalan kirim), sampai TTL 24 jam sejak dibuat.
				if (now - delivery.createdAt.getTime() > PLACEHOLDER_TTL_MS) {
					if (
						await markSkipped(
							db,
							delivery.id,
							claimToken,
							'Tidak ada subscription push dalam 24 jam.'
						)
					) {
						result.skipped++;
					}
				} else {
					await deferDelivery(
						db,
						delivery.id,
						claimToken,
						now + PLACEHOLDER_DEFER_MS,
						'Belum ada subscription push penerima.'
					);
					result.retried++;
				}
				continue;
			}
			const subscription = (
				await db
					.select()
					.from(schema.pushSubscriptions)
					.where(eq(schema.pushSubscriptions.id, delivery.subscriptionId))
					.limit(1)
			)[0];
			if (!subscription) {
				const outcome = await markRetryOrFailed(
					db,
					delivery,
					claimToken,
					'Subscription push sudah tidak ada.',
					now,
					1
				);
				result[outcome]++;
				continue;
			}
			const keys: VapidKeys = vapid;
			const payload = JSON.stringify({
				title: 'Musang Online',
				body: text,
				url: '/',
				alertId: alert.id
			});
			const sent = await sendWebPush(subscription, payload, keys, fetchFn, fetchTimeoutMs);
			if (sent.ok) {
				if (await markSent(db, delivery.id, claimToken, now)) result.sent++;
			} else if (sent.gone) {
				await db
					.delete(schema.pushSubscriptions)
					.where(eq(schema.pushSubscriptions.id, subscription.id));
				result.removedSubscriptions++;
				const outcome = await markRetryOrFailed(db, delivery, claimToken, sent.error, now, 1);
				result[outcome]++;
			} else {
				const outcome = await markRetryOrFailed(
					db,
					delivery,
					claimToken,
					sent.error,
					now,
					maxAttempts
				);
				result[outcome]++;
			}
			continue;
		}

		if (delivery.channel === 'telegram') {
			const sent = await sendTelegram(
				delivery.target ?? '',
				text,
				fetchFn,
				deps.telegramBotToken,
				fetchTimeoutMs
			);
			if (sent.ok) {
				if (await markSent(db, delivery.id, claimToken, now)) result.sent++;
			} else {
				const outcome = await markRetryOrFailed(
					db,
					delivery,
					claimToken,
					sent.error,
					now,
					maxAttempts
				);
				result[outcome]++;
			}
			continue;
		}

		if (delivery.channel === 'email') {
			const sent = await sendEmailWebhook(
				delivery.target ?? '',
				'Peringatan Musang Online',
				text,
				fetchFn,
				deps.emailWebhook,
				fetchTimeoutMs
			);
			if (sent.ok) {
				if (await markSent(db, delivery.id, claimToken, now)) result.sent++;
			} else {
				const outcome = await markRetryOrFailed(
					db,
					delivery,
					claimToken,
					sent.error,
					now,
					maxAttempts
				);
				result[outcome]++;
			}
			continue;
		}

		// Kanal tak dikenal (mis. in-app yang tertinggal): anggap selesai.
		if (await markSent(db, delivery.id, claimToken, now)) result.sent++;
	}
	await setSetting(db, 'last_outbox_at', new Date(now).toISOString());
	return result;
}
