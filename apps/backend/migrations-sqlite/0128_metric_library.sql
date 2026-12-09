CREATE TABLE `project_metric` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`aliases` text DEFAULT '[]' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`formula` text DEFAULT '' NOT NULL,
	`dimensions` text DEFAULT '[]' NOT NULL,
	`filters` text DEFAULT '[]' NOT NULL,
	`unit` text,
	`grain` text,
	`sql_expression` text,
	`examples` text,
	`source_type` text DEFAULT 'manual' NOT NULL,
	`source_file` text,
	`created_by` text,
	`updated_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `project_metric_project_name_key_idx` ON `project_metric` (`project_id`,`name_key`);--> statement-breakpoint
CREATE INDEX `project_metric_project_updated_idx` ON `project_metric` (`project_id`,`updated_at`);