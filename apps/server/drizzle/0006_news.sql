CREATE TABLE `news_feeds` (
	`source` text PRIMARY KEY NOT NULL,
	`checked_at` integer NOT NULL,
	`error` text
);
--> statement-breakpoint
CREATE TABLE `news_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`excerpt` text,
	`points` integer,
	`comments` integer,
	`published_at` integer NOT NULL,
	`status` text DEFAULT 'nuova' NOT NULL,
	`study` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `news_items_url` ON `news_items` (`url`);--> statement-breakpoint
CREATE INDEX `news_items_status_time` ON `news_items` (`status`,`published_at`);