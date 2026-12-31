-- Review S7: index untuk jalur query yang sebelumnya full-table scan
-- (akses per profil, token per profil, undangan, audit, tabel Better Auth,
-- delivery per alert). Idempoten: aman diterapkan pada DB yang sebagian
-- indexnya sudah dibuat manual.
CREATE INDEX IF NOT EXISTS `profile_access_profile_id_idx` ON `profile_access` (`profile_id`);
CREATE INDEX IF NOT EXISTS `pairing_tokens_profile_id_idx` ON `pairing_tokens` (`profile_id`);
CREATE INDEX IF NOT EXISTS `invites_email_idx` ON `invites` (`email`);
CREATE INDEX IF NOT EXISTS `invites_created_at_idx` ON `invites` (`created_at`);
CREATE INDEX IF NOT EXISTS `audit_log_created_at_idx` ON `audit_log` (`created_at`);
CREATE INDEX IF NOT EXISTS `passkey_user_id_idx` ON `passkey` (`user_id`);
CREATE INDEX IF NOT EXISTS `push_subscriptions_user_id_idx` ON `push_subscriptions` (`user_id`);
CREATE INDEX IF NOT EXISTS `session_user_id_idx` ON `session` (`user_id`);
CREATE INDEX IF NOT EXISTS `account_user_id_idx` ON `account` (`user_id`);
CREATE INDEX IF NOT EXISTS `two_factor_user_id_idx` ON `twoFactor` (`user_id`);
CREATE INDEX IF NOT EXISTS `verification_identifier_idx` ON `verification` (`identifier`);
CREATE INDEX IF NOT EXISTS `alert_deliveries_alert_id_idx` ON `alert_deliveries` (`alert_id`);
