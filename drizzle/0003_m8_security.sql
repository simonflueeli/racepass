CREATE TABLE `purchase_record` (
	`stripe_checkout_session_id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`amount_total` integer,
	`currency` text,
	`status` text NOT NULL,
	`purchased_at` integer NOT NULL,
	`account_deleted_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`key` text NOT NULL,
	`window_start` integer NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`key`, `window_start`)
);
--> statement-breakpoint
CREATE INDEX `rate_limit_expires_at_idx` ON `rate_limit` (`expires_at`);--> statement-breakpoint
ALTER TABLE `entitlement` ADD `amount_total` integer;--> statement-breakpoint
ALTER TABLE `entitlement` ADD `currency` text;