CREATE TABLE `drafts` (
	`key` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`base_sha` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
