CREATE TABLE `weather_email` (
	`id` text PRIMARY KEY NOT NULL,
	`race_id` text NOT NULL,
	`kind` text NOT NULL,
	`day` text NOT NULL,
	`plan_version` integer NOT NULL,
	`sent_at` integer NOT NULL,
	FOREIGN KEY (`race_id`) REFERENCES `race`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `weather_email_race_day_idx` ON `weather_email` (`race_id`,`day`);--> statement-breakpoint
CREATE TABLE `weather_forecast` (
	`location_key` text PRIMARY KEY NOT NULL,
	`lat` real NOT NULL,
	`lon` real NOT NULL,
	`fetched_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`last_modified` text,
	`forecast_json` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `user` ADD `weather_emails` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `weather_check` ADD `conditions_json` text;--> statement-breakpoint
ALTER TABLE `weather_check` ADD `plan_version` integer;--> statement-breakpoint
ALTER TABLE `weather_check` ADD `delta_json` text;