-- Fase 4: UI admin, passkey/TOTP, Web Push dari outbox.
-- Backward-compatible: hanya kolom baru nullable + index baru.
ALTER TABLE `invites` ADD COLUMN `revoked_at` integer;
ALTER TABLE `alert_deliveries` ADD COLUMN `recipient_user_id` text REFERENCES `user`(`id`) ON DELETE SET NULL;
ALTER TABLE `alert_deliveries` ADD COLUMN `subscription_id` text REFERENCES `push_subscriptions`(`id`) ON DELETE SET NULL;
ALTER TABLE `alert_deliveries` ADD COLUMN `target` text;
ALTER TABLE `alert_deliveries` ADD COLUMN `dedupe_key` text;
ALTER TABLE `alert_deliveries` ADD COLUMN `claim_token` text;
ALTER TABLE `alert_deliveries` ADD COLUMN `claimed_at` integer;
UPDATE `alert_deliveries` SET `dedupe_key` = `id` WHERE `dedupe_key` IS NULL;
CREATE UNIQUE INDEX `alert_deliveries_dedupe_unique` ON `alert_deliveries` (`dedupe_key`);
CREATE INDEX `alert_deliveries_due` ON `alert_deliveries` (`state`, `next_attempt_at`);
ALTER TABLE `push_subscriptions` ADD COLUMN `user_agent` text;
ALTER TABLE `push_subscriptions` ADD COLUMN `updated_at` integer;
UPDATE `push_subscriptions` SET `updated_at` = `created_at` WHERE `updated_at` IS NULL;
