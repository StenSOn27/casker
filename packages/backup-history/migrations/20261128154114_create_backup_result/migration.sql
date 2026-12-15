CREATE TABLE `backup_result` (
	`id` text PRIMARY KEY,
	`driverType` text NOT NULL,
	`filePath` text NOT NULL,
	`sizeBytes` integer NOT NULL,
	`status` text NOT NULL,
	`name` text NOT NULL,
	`errorMessage` text,
	`created_at` text NOT NULL
);
