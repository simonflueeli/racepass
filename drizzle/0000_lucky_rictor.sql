CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `aid_station` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`km` real NOT NULL,
	`label` text NOT NULL,
	`source` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `course`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `aid_station_course_id_idx` ON `aid_station` (`course_id`);--> statement-breakpoint
CREATE TABLE `athlete_profile` (
	`user_id` text PRIMARY KEY NOT NULL,
	`swim_pace_s_per_100m` real NOT NULL,
	`ftp_w` real,
	`position` text NOT NULL,
	`run_threshold_s_per_km` real NOT NULL,
	`weight_kg` real NOT NULL,
	`sweat_l_per_h` real NOT NULL,
	`salty` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `calibration` (
	`user_id` text PRIMARY KEY NOT NULL,
	`bike_factor` real DEFAULT 1 NOT NULL,
	`run_fade_factor` real DEFAULT 1 NOT NULL,
	`swim_factor` real DEFAULT 1 NOT NULL,
	`races_count` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `cheer_link` (
	`slug` text PRIMARY KEY NOT NULL,
	`race_id` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`athlete_display_name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`race_id`) REFERENCES `race`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cheer_link_race_id_unique` ON `cheer_link` (`race_id`);--> statement-breakpoint
CREATE TABLE `course` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`sport` text NOT NULL,
	`r2_gpx_key` text NOT NULL,
	`r2_profile_key` text NOT NULL,
	`distance_m` real NOT NULL,
	`gain_m` real NOT NULL,
	`loops` integer NOT NULL,
	`start_lat` real NOT NULL,
	`start_lon` real NOT NULL,
	`bbox` text NOT NULL,
	`file_name` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `course_user_id_idx` ON `course` (`user_id`);--> statement-breakpoint
CREATE TABLE `entitlement` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`race_id` text,
	`valid_until` integer,
	`stripe_checkout_session_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`race_id`) REFERENCES `race`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entitlement_stripe_checkout_session_id_unique` ON `entitlement` (`stripe_checkout_session_id`);--> statement-breakpoint
CREATE INDEX `entitlement_user_id_idx` ON `entitlement` (`user_id`);--> statement-breakpoint
CREATE TABLE `plan` (
	`id` text PRIMARY KEY NOT NULL,
	`race_id` text NOT NULL,
	`version` integer NOT NULL,
	`engine_version` text NOT NULL,
	`inputs_json` text NOT NULL,
	`weather_json` text,
	`output_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`race_id`) REFERENCES `race`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_race_version_idx` ON `plan` (`race_id`,`version`);--> statement-breakpoint
CREATE TABLE `race` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`distance_type` text NOT NULL,
	`date` text,
	`start_time` text NOT NULL,
	`timezone` text,
	`bike_course_id` text NOT NULL,
	`run_course_id` text,
	`goal_type` text NOT NULL,
	`goal_time_s` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`bike_course_id`) REFERENCES `course`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`run_course_id`) REFERENCES `course`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `race_user_id_idx` ON `race` (`user_id`);--> statement-breakpoint
CREATE TABLE `race_result` (
	`id` text PRIMARY KEY NOT NULL,
	`race_id` text NOT NULL,
	`source` text NOT NULL,
	`legs_json` text NOT NULL,
	`climbs_json` text,
	`run_km_json` text,
	`imported_at` integer NOT NULL,
	FOREIGN KEY (`race_id`) REFERENCES `race`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`is_admin` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);--> statement-breakpoint
CREATE TABLE `weather_check` (
	`id` text PRIMARY KEY NOT NULL,
	`race_id` text NOT NULL,
	`fetched_at` integer NOT NULL,
	`forecast_json` text NOT NULL,
	`changed_targets` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`race_id`) REFERENCES `race`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `weather_check_race_id_idx` ON `weather_check` (`race_id`);