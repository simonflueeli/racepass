CREATE TABLE `review_email` (
	`race_id` text PRIMARY KEY NOT NULL,
	`sent_at` integer NOT NULL,
	FOREIGN KEY (`race_id`) REFERENCES `race`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `review_file` (
	`race_id` text NOT NULL,
	`slot` integer NOT NULL,
	`r2_key` text NOT NULL,
	`file_name` text,
	`sport` text,
	`bytes` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`race_id`, `slot`),
	FOREIGN KEY (`race_id`) REFERENCES `race`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `athlete_profile` ADD `carbs_factor` real;--> statement-breakpoint
ALTER TABLE `athlete_profile` ADD `fluid_factor` real;--> statement-breakpoint
ALTER TABLE `athlete_profile` ADD `run_hold_back` real;--> statement-breakpoint
ALTER TABLE `user` ADD `review_emails` integer DEFAULT true NOT NULL;--> statement-breakpoint
-- Hand-written: keep the single opt-in file of earlier reviews as slot 1 (same R2 key).
INSERT INTO `review_file` (`race_id`, `slot`, `r2_key`, `file_name`, `sport`, `bytes`, `created_at`) SELECT `race_id`, 1, `r2_fit_key`, `file_name`, NULL, COALESCE(`fit_bytes`, 0), COALESCE(`updated_at`, `imported_at`) FROM `race_result` WHERE `r2_fit_key` IS NOT NULL;--> statement-breakpoint
ALTER TABLE `race_result` DROP COLUMN `r2_fit_key`;--> statement-breakpoint
ALTER TABLE `race_result` DROP COLUMN `fit_bytes`;