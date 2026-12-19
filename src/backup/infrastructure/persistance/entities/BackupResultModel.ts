import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const backupResultModel = sqliteTable('backup_result', {
  id: text('id').primaryKey(),
  driverType: text('driverType').notNull(),
  filePath: text('filePath').notNull(),
  sizeBytes: integer('sizeBytes', { mode: 'number' }).notNull(),
  status: text('status').notNull(),
  name: text('name').notNull(),
  errorMessage: text('errorMessage'),
  createdAt: text('created_at').notNull(),
});

export type BackupResultRow = typeof backupResultModel.$inferSelect;
