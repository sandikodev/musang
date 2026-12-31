import { sql } from 'drizzle-orm';
import {
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';

/**
 * Skema database. Tabel Better Auth (user/session/account/verification/
 * twoFactor/passkey) mengikuti getSchema() better-auth 1.7.32 dengan plugin
 * two-factor + passkey dan kolom tambahan `role`. Tabel aplikasi di bawahnya.
 * Migrasi SQL ditulis manual di apps/server/drizzle/*.sql dan diterapkan apps/server/scripts/migrate.ts
 * (drizzle-kit sengaja tidak dipakai: ia menarik paket tsx transitif).
 */

const ts = (name: string) => integer(name, { mode: 'timestamp_ms' });
const bool = (name: string) => integer(name, { mode: 'boolean' });

export const user = sqliteTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: bool('email_verified').notNull().default(false),
	image: text('image'),
	role: text('role').notNull().default('member'),
	twoFactorEnabled: bool('two_factor_enabled').default(false),
	createdAt: ts('created_at').notNull(),
	updatedAt: ts('updated_at').notNull()
});

export const session = sqliteTable(
	'session',
	{
		id: text('id').primaryKey(),
		expiresAt: ts('expires_at').notNull(),
		token: text('token').notNull().unique(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		createdAt: ts('created_at').notNull(),
		updatedAt: ts('updated_at').notNull()
	},
	(table) => [index('session_user_id_idx').on(table.userId)]
);

export const account = sqliteTable(
	'account',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id').notNull(),
		providerId: text('provider_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: ts('access_token_expires_at'),
		refreshTokenExpiresAt: ts('refresh_token_expires_at'),
		scope: text('scope'),
		password: text('password'),
		createdAt: ts('created_at').notNull(),
		updatedAt: ts('updated_at').notNull()
	},
	(table) => [index('account_user_id_idx').on(table.userId)]
);

export const verification = sqliteTable(
	'verification',
	{
		id: text('id').primaryKey(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: ts('expires_at').notNull(),
		createdAt: ts('created_at').notNull(),
		updatedAt: ts('updated_at').notNull()
	},
	(table) => [index('verification_identifier_idx').on(table.identifier)]
);

export const twoFactor = sqliteTable(
	'twoFactor',
	{
		id: text('id').primaryKey(),
		secret: text('secret').notNull(),
		backupCodes: text('backup_codes').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		verified: bool('verified').default(false),
		failedVerificationCount: integer('failed_verification_count').default(0),
		lockedUntil: ts('locked_until')
	},
	(table) => [index('two_factor_user_id_idx').on(table.userId)]
);

export const passkey = sqliteTable(
	'passkey',
	{
		id: text('id').primaryKey(),
		name: text('name'),
		publicKey: text('public_key').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		credentialID: text('credential_id').notNull(),
		counter: integer('counter').notNull(),
		deviceType: text('device_type').notNull(),
		backedUp: bool('backed_up').notNull(),
		transports: text('transports'),
		aaguid: text('aaguid'),
		createdAt: ts('created_at')
	},
	(table) => [index('passkey_user_id_idx').on(table.userId)]
);

export const monitoredProfiles = sqliteTable('monitored_profiles', {
	id: text('id').primaryKey(),
	email: text('email').notNull().unique(),
	label: text('label').notNull(),
	plan: text('plan'),
	status: text('status').notNull().default('siap'),
	currentTask: text('current_task'),
	claimedUserId: text('claimed_user_id').references(() => user.id, { onDelete: 'set null' }),
	lastSeenAt: ts('last_seen_at'),
	createdAt: ts('created_at').notNull(),
	updatedAt: ts('updated_at').notNull()
});

export const profileAccess = sqliteTable(
	'profile_access',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		profileId: text('profile_id')
			.notNull()
			.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
		role: text('role').notNull().default('viewer'),
		createdAt: ts('created_at').notNull()
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.profileId] }),
		index('profile_access_profile_id_idx').on(table.profileId)
	]
);

export const watchLinks = sqliteTable(
	'watch_links',
	{
		watcherProfileId: text('watcher_profile_id')
			.notNull()
			.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
		watchedProfileId: text('watched_profile_id')
			.notNull()
			.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
		enabled: bool('enabled').notNull().default(true),
		thresholdPercent: integer('threshold_percent').notNull().default(80),
		staleHours: integer('stale_hours').notNull().default(24),
		createdAt: ts('created_at').notNull()
	},
	(table) => [primaryKey({ columns: [table.watcherProfileId, table.watchedProfileId] })]
);

export const pairingTokens = sqliteTable(
	'pairing_tokens',
	{
		id: text('id').primaryKey(),
		profileId: text('profile_id')
			.notNull()
			.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
		tokenHash: text('token_hash').notNull().unique(),
		scope: text('scope').notNull().default('checkin:write'),
		createdAt: ts('created_at').notNull(),
		expiresAt: ts('expires_at'),
		revokedAt: ts('revoked_at'),
		lastUsedAt: ts('last_used_at')
	},
	(table) => [index('pairing_tokens_profile_id_idx').on(table.profileId)]
);

export const checkins = sqliteTable(
	'checkins',
	{
		id: text('id').primaryKey(),
		profileId: text('profile_id')
			.notNull()
			.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
		pairingTokenId: text('pairing_token_id').references(() => pairingTokens.id, {
			onDelete: 'set null'
		}),
		idempotencyKey: text('idempotency_key').notNull(),
		nonce: text('nonce').notNull(),
		schemaVersion: integer('schema_version').notNull(),
		usedPercent: real('used_percent').notNull(),
		additionalUsedPercent: real('additional_used_percent'),
		resetAt: ts('reset_at'),
		status: text('status').notNull().default('siap'),
		currentTask: text('current_task'),
		source: text('source').notNull().default('webhook'),
		recordedAt: ts('recorded_at').notNull(),
		receivedAt: ts('received_at').notNull()
	},
	(table) => [
		uniqueIndex('checkins_idempotency').on(table.profileId, table.idempotencyKey),
		uniqueIndex('checkins_nonce').on(table.pairingTokenId, table.nonce),
		index('checkins_profile_recorded').on(table.profileId, table.recordedAt)
	]
);

export const quotaSnapshots = sqliteTable(
	'quota_snapshots',
	{
		id: text('id').primaryKey(),
		profileId: text('profile_id')
			.notNull()
			.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
		checkinId: text('checkin_id').references(() => checkins.id, { onDelete: 'set null' }),
		usedPercent: real('used_percent').notNull(),
		additionalUsedPercent: real('additional_used_percent'),
		resetAt: ts('reset_at'),
		source: text('source').notNull(),
		recordedAt: ts('recorded_at').notNull()
	},
	(table) => [index('snapshots_profile_recorded').on(table.profileId, table.recordedAt)]
);

export const activityEvents = sqliteTable('activity_events', {
	id: text('id').primaryKey(),
	profileId: text('profile_id').references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
	kind: text('kind').notNull(),
	message: text('message').notNull(),
	source: text('source').notNull().default('system'),
	createdAt: ts('created_at').notNull()
});

export const alerts = sqliteTable(
	'alerts',
	{
		id: text('id').primaryKey(),
		profileId: text('profile_id')
			.notNull()
			.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
		kind: text('kind').notNull(),
		state: text('state').notNull().default('active'),
		message: text('message').notNull(),
		firstSeenAt: ts('first_seen_at').notNull(),
		lastSeenAt: ts('last_seen_at').notNull(),
		resolvedAt: ts('resolved_at')
	},
	(table) => [
		index('alerts_profile_state').on(table.profileId, table.state),
		// Satu alert aktif per (profil, kind); deklarasi ini harus sama dengan
		// index parsial di drizzle/0000_init.sql agar onConflictDoNothing andal.
		uniqueIndex('alerts_active_dedupe').on(table.profileId, table.kind).where(sql`state = 'active'`)
	]
);

export const pushSubscriptions = sqliteTable(
	'push_subscriptions',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		endpoint: text('endpoint').notNull().unique(),
		p256dh: text('p256dh').notNull(),
		auth: text('auth').notNull(),
		userAgent: text('user_agent'),
		createdAt: ts('created_at').notNull(),
		updatedAt: ts('updated_at')
	},
	(table) => [index('push_subscriptions_user_id_idx').on(table.userId)]
);

export const alertDeliveries = sqliteTable(
	'alert_deliveries',
	{
		id: text('id').primaryKey(),
		alertId: text('alert_id')
			.notNull()
			.references(() => alerts.id, { onDelete: 'cascade' }),
		channel: text('channel').notNull(),
		recipientUserId: text('recipient_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		subscriptionId: text('subscription_id').references(() => pushSubscriptions.id, {
			onDelete: 'set null'
		}),
		target: text('target'),
		dedupeKey: text('dedupe_key').unique(),
		claimToken: text('claim_token'),
		claimedAt: ts('claimed_at'),
		state: text('state').notNull().default('pending'),
		attempts: integer('attempts').notNull().default(0),
		nextAttemptAt: ts('next_attempt_at'),
		lastError: text('last_error'),
		createdAt: ts('created_at').notNull(),
		sentAt: ts('sent_at')
	},
	(table) => [
		index('alert_deliveries_due').on(table.state, table.nextAttemptAt),
		index('alert_deliveries_alert_id_idx').on(table.alertId)
	]
);

export const invites = sqliteTable(
	'invites',
	{
		id: text('id').primaryKey(),
		email: text('email').notNull(),
		tokenHash: text('token_hash').notNull().unique(),
		role: text('role').notNull().default('member'),
		createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
		expiresAt: ts('expires_at').notNull(),
		usedAt: ts('used_at'),
		revokedAt: ts('revoked_at'),
		createdAt: ts('created_at').notNull()
	},
	(table) => [
		index('invites_email_idx').on(table.email),
		index('invites_created_at_idx').on(table.createdAt)
	]
);

export const auditLog = sqliteTable(
	'audit_log',
	{
		id: text('id').primaryKey(),
		actorUserId: text('actor_user_id').references(() => user.id, { onDelete: 'set null' }),
		action: text('action').notNull(),
		target: text('target'),
		detail: text('detail'),
		createdAt: ts('created_at').notNull()
	},
	(table) => [index('audit_log_created_at_idx').on(table.createdAt)]
);

export const settings = sqliteTable('settings', {
	key: text('key').primaryKey(),
	value: text('value').notNull(),
	updatedAt: ts('updated_at').notNull()
});

export const personas = sqliteTable('personas', {
	profileId: text('profile_id')
		.primaryKey()
		.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	role: text('role').notNull().default(''),
	skillsJson: text('skills_json').notNull().default('[]'),
	soul: text('soul'),
	memoryScope: text('memory_scope').notNull().default('pribadi'),
	capabilitiesJson: text('capabilities_json').notNull().default('[]'),
	trust: text('trust').notNull().default('sedang'),
	updatedByUserId: text('updated_by_user_id').references(() => user.id, {
		onDelete: 'set null'
	}),
	createdAt: ts('created_at').notNull(),
	updatedAt: ts('updated_at').notNull()
});

export const handoffs = sqliteTable(
	'handoffs',
	{
		id: text('id').primaryKey(),
		fromProfileId: text('from_profile_id')
			.notNull()
			.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
		toProfileId: text('to_profile_id')
			.notNull()
			.references(() => monitoredProfiles.id, { onDelete: 'cascade' }),
		kind: text('kind').notNull().default('task'),
		title: text('title').notNull(),
		body: text('body').notNull(),
		status: text('status').notNull().default('submitted'),
		idempotencyKey: text('idempotency_key').notNull(),
		leaseHolderProfileId: text('lease_holder_profile_id').references(() => monitoredProfiles.id, {
			onDelete: 'set null'
		}),
		leaseTokenHash: text('lease_token_hash'),
		leaseExpiresAt: ts('lease_expires_at'),
		acknowledgedAt: ts('acknowledged_at'),
		result: text('result'),
		createdAt: ts('created_at').notNull(),
		updatedAt: ts('updated_at').notNull()
	},
	(table) => [
		uniqueIndex('handoffs_idempotency').on(table.fromProfileId, table.idempotencyKey),
		index('handoffs_inbox').on(table.toProfileId, table.status, table.createdAt),
		index('handoffs_outbox').on(table.fromProfileId, table.createdAt)
	]
);
