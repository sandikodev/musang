-- Additional tokens meter terpisah dari kuota mingguan (roadmap).
-- Backward-compatible: kolom nullable baru, payload check-in lama tetap sah.
ALTER TABLE `checkins` ADD COLUMN `additional_used_percent` real;
ALTER TABLE `quota_snapshots` ADD COLUMN `additional_used_percent` real;
