ALTER TABLE `events` ADD `join_version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `participants` ADD `self_registered` integer DEFAULT false NOT NULL;