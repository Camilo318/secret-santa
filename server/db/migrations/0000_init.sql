CREATE TABLE `assignments` (
	`event_id` text NOT NULL,
	`giver_id` text NOT NULL,
	`recipient_id` text NOT NULL,
	PRIMARY KEY(`event_id`, `giver_id`),
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`giver_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recipient_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "assignments_not_self" CHECK("assignments"."giver_id" <> "assignments"."recipient_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assignments_event_recipient` ON `assignments` (`event_id`,`recipient_id`);--> statement-breakpoint
CREATE TABLE `email_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`participant_id` text,
	`to_email` text NOT NULL,
	`kind` text NOT NULL,
	`provider_message_id` text,
	`status` text DEFAULT 'queued' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`participant_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `email_deliveries_participant` ON `email_deliveries` (`participant_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`date` text,
	`budget` text,
	`notes` text,
	`organizer_email` text NOT NULL,
	`admin_token_hash` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`drawn_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `events_admin_token_hash_unique` ON `events` (`admin_token_hash`);--> statement-breakpoint
CREATE TABLE `exclusions` (
	`event_id` text NOT NULL,
	`participant_a_id` text NOT NULL,
	`participant_b_id` text NOT NULL,
	PRIMARY KEY(`event_id`, `participant_a_id`, `participant_b_id`),
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`participant_a_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`participant_b_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "exclusions_canonical_order" CHECK("exclusions"."participant_a_id" < "exclusions"."participant_b_id")
);
--> statement-breakpoint
CREATE TABLE `participants` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`email` text NOT NULL,
	`email_key` text NOT NULL,
	`link_token_hash` text NOT NULL,
	`wishlist` text DEFAULT '' NOT NULL,
	`wishlist_updated_at` integer,
	`viewed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `participants_link_token_hash_unique` ON `participants` (`link_token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `participants_event_name` ON `participants` (`event_id`,`name_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `participants_event_email` ON `participants` (`event_id`,`email_key`);