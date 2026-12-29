CREATE TABLE `entries` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner` text NOT NULL,
	`id` text NOT NULL,
	`rev` text NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `owner_id` ON `entries` (`owner`,`id`);--> statement-breakpoint
CREATE INDEX `owner_seq` ON `entries` (`owner`,`seq`);