CREATE TABLE `health_shortcuts` (
	`owner` text PRIMARY KEY NOT NULL,
	`digest` text NOT NULL,
	`timezone` text NOT NULL,
	`linked` integer NOT NULL,
	`last` integer,
	`imported` integer,
	`skipped` integer,
	`invalid` integer,
	`weight_status` text,
	`receipt` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `health_shortcuts_digest_unique` ON `health_shortcuts` (`digest`);