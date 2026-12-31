CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`role` text DEFAULT 'member' NOT NULL,
	`two_factor_enabled` integer DEFAULT false,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE TABLE `twoFactor` (
	`id` text PRIMARY KEY NOT NULL,
	`secret` text NOT NULL,
	`backup_codes` text NOT NULL,
	`user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
	`verified` integer DEFAULT false,
	`failed_verification_count` integer DEFAULT 0,
	`locked_until` integer
);
CREATE TABLE `passkey` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`public_key` text NOT NULL,
	`user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
	`credential_id` text NOT NULL,
	`counter` integer NOT NULL,
	`device_type` text NOT NULL,
	`backed_up` integer NOT NULL,
	`transports` text,
	`aaguid` text,
	`created_at` integer
);
CREATE TABLE `monitored_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`label` text NOT NULL,
	`plan` text,
	`status` text DEFAULT 'siap' NOT NULL,
	`current_task` text,
	`claimed_user_id` text REFERENCES `user`(`id`) ON DELETE SET NULL,
	`last_seen_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX `monitored_profiles_email_unique` ON `monitored_profiles` (`email`);
CREATE TABLE `profile_access` (
	`user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
	`profile_id` text NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE CASCADE,
	`role` text DEFAULT 'viewer' NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `profile_id`)
);
CREATE TABLE `watch_links` (
	`watcher_profile_id` text NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE CASCADE,
	`watched_profile_id` text NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE CASCADE,
	`enabled` integer DEFAULT true NOT NULL,
	`threshold_percent` integer DEFAULT 80 NOT NULL,
	`stale_hours` integer DEFAULT 24 NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`watcher_profile_id`, `watched_profile_id`)
);
CREATE TABLE `pairing_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE CASCADE,
	`token_hash` text NOT NULL,
	`scope` text DEFAULT 'checkin:write' NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer,
	`revoked_at` integer,
	`last_used_at` integer
);
CREATE UNIQUE INDEX `pairing_tokens_token_hash_unique` ON `pairing_tokens` (`token_hash`);
CREATE TABLE `checkins` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE CASCADE,
	`pairing_token_id` text REFERENCES `pairing_tokens`(`id`) ON DELETE SET NULL,
	`idempotency_key` text NOT NULL,
	`nonce` text NOT NULL,
	`schema_version` integer NOT NULL,
	`used_percent` real NOT NULL,
	`reset_at` integer,
	`status` text DEFAULT 'siap' NOT NULL,
	`current_task` text,
	`source` text DEFAULT 'webhook' NOT NULL,
	`recorded_at` integer NOT NULL,
	`received_at` integer NOT NULL
);
CREATE UNIQUE INDEX `checkins_idempotency` ON `checkins` (`profile_id`, `idempotency_key`);
CREATE UNIQUE INDEX `checkins_nonce` ON `checkins` (`pairing_token_id`, `nonce`);
CREATE INDEX `checkins_profile_recorded` ON `checkins` (`profile_id`, `recorded_at`);
CREATE TABLE `quota_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE CASCADE,
	`checkin_id` text REFERENCES `checkins`(`id`) ON DELETE SET NULL,
	`used_percent` real NOT NULL,
	`reset_at` integer,
	`source` text NOT NULL,
	`recorded_at` integer NOT NULL
);
CREATE INDEX `snapshots_profile_recorded` ON `quota_snapshots` (`profile_id`, `recorded_at`);
CREATE TABLE `activity_events` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text REFERENCES `monitored_profiles`(`id`) ON DELETE CASCADE,
	`kind` text NOT NULL,
	`message` text NOT NULL,
	`source` text DEFAULT 'system' NOT NULL,
	`created_at` integer NOT NULL
);
CREATE TABLE `alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE CASCADE,
	`kind` text NOT NULL,
	`state` text DEFAULT 'active' NOT NULL,
	`message` text NOT NULL,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`resolved_at` integer
);
CREATE INDEX `alerts_profile_state` ON `alerts` (`profile_id`, `state`);
CREATE UNIQUE INDEX `alerts_active_dedupe` ON `alerts` (`profile_id`, `kind`) WHERE `state` = 'active';
CREATE TABLE `alert_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`alert_id` text NOT NULL REFERENCES `alerts`(`id`) ON DELETE CASCADE,
	`channel` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer,
	`last_error` text,
	`created_at` integer NOT NULL,
	`sent_at` integer
);
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`created_at` integer NOT NULL
);
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`token_hash` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`created_by` text REFERENCES `user`(`id`) ON DELETE SET NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL
);
CREATE UNIQUE INDEX `invites_token_hash_unique` ON `invites` (`token_hash`);
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text REFERENCES `user`(`id`) ON DELETE SET NULL,
	`action` text NOT NULL,
	`target` text,
	`detail` text,
	`created_at` integer NOT NULL
);
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL
);
