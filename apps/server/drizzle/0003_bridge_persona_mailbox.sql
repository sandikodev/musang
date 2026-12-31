-- Agent bridge (ADR 0008 tahap 2): persona registry + mailbox handoff.
-- Backward-compatible: hanya tabel baru, tidak mengubah tabel lama.
CREATE TABLE IF NOT EXISTS `personas` (
	`profile_id` text PRIMARY KEY NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE cascade,
	`name` text NOT NULL,
	`role` text NOT NULL DEFAULT '',
	`skills_json` text NOT NULL DEFAULT '[]',
	`soul` text,
	`memory_scope` text NOT NULL DEFAULT 'pribadi',
	`capabilities_json` text NOT NULL DEFAULT '[]',
	`trust` text NOT NULL DEFAULT 'sedang',
	`updated_by_user_id` text REFERENCES `user`(`id`) ON DELETE set null,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE TABLE IF NOT EXISTS `handoffs` (
	`id` text PRIMARY KEY NOT NULL,
	`from_profile_id` text NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE cascade,
	`to_profile_id` text NOT NULL REFERENCES `monitored_profiles`(`id`) ON DELETE cascade,
	`kind` text NOT NULL DEFAULT 'task',
	`title` text NOT NULL,
	`body` text NOT NULL,
	`status` text NOT NULL DEFAULT 'submitted',
	`idempotency_key` text NOT NULL,
	`lease_holder_profile_id` text REFERENCES `monitored_profiles`(`id`) ON DELETE set null,
	`lease_token_hash` text,
	`lease_expires_at` integer,
	`acknowledged_at` integer,
	`result` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS `handoffs_idempotency` ON `handoffs` (`from_profile_id`, `idempotency_key`);
CREATE INDEX IF NOT EXISTS `handoffs_inbox` ON `handoffs` (`to_profile_id`, `status`, `created_at`);
CREATE INDEX IF NOT EXISTS `handoffs_outbox` ON `handoffs` (`from_profile_id`, `created_at`);
