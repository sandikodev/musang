import * as v from 'valibot';
import type { Db } from '../db';
import { env } from '../env';
import * as schema from '../schema';

/**
 * Primitif bersama lapisan application: audit, settings, validasi email/role,
 * parser daftar email, dan kanal alert terkonfigurasi. Modul kecil ini ada
 * agar outbox/push/CLI tidak bergantung pada admin.ts yang besar, dan agar
 * jalur admin maupun CLI memakai validasi yang sama persis.
 */

export const UserRoleSchema = v.picklist(['admin', 'member', 'viewer']);
export const ProfileAccessRoleSchema = v.picklist(['member', 'viewer']);
export const EmailSchema = v.pipe(v.string(), v.trim(), v.toLowerCase(), v.email());

export function parseEmail(raw: string): string {
	const parsed = v.safeParse(EmailSchema, raw);
	if (!parsed.success) throw new Error(`Email tidak valid: ${raw}`);
	return parsed.output;
}

/** Satu parser daftar email tempelan (spasi/koma/titik-koma/baris baru). */
export function parseEmailList(raw: string): string[] {
	return raw.split(/[\s,;]+/).filter(Boolean);
}

export async function audit(
	db: Db,
	actorUserId: string | null,
	action: string,
	target: string | null,
	detail: string | null = null
): Promise<void> {
	await db.insert(schema.auditLog).values({
		id: crypto.randomUUID(),
		actorUserId,
		action,
		target,
		detail,
		createdAt: new Date()
	});
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
	await db
		.insert(schema.settings)
		.values({ key, value, updatedAt: new Date() })
		.onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
}

export interface AlertChannels {
	push: boolean;
	telegramChatId: string | null;
	emailTo: string | null;
}

/** Satu-satunya definisi kanal alert yang terkonfigurasi dari env. */
export function configuredAlertChannels(): AlertChannels {
	const config = env();
	return {
		push: Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY),
		telegramChatId:
			config.TELEGRAM_BOT_TOKEN && config.TELEGRAM_CHAT_ID ? config.TELEGRAM_CHAT_ID : null,
		emailTo: config.EMAIL_WEBHOOK_URL && config.EMAIL_ALERT_TO ? config.EMAIL_ALERT_TO : null
	};
}
