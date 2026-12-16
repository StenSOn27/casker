import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

// Table and column names are kept as created by the first migration, so
// databases written by earlier casker versions stay readable.
export const backupResultModel = sqliteTable(
  'backup_result',
  {
    id: text('id').primaryKey(),
    driverType: text('driverType').notNull(),
    filePath: text('filePath').notNull(),
    sizeBytes: integer('sizeBytes', { mode: 'number' }).notNull(),
    status: text('status').notNull(),
    name: text('name').notNull(),
    errorMessage: text('errorMessage'),
    createdAt: text('created_at').notNull(),
  },
  // Listing always sorts by created_at DESC; without this index every
  // listing scans the whole table and sorts it in a temp B-tree.
  (t) => [index('backup_result_created_at_idx').on(t.createdAt)],
);

export type BackupResultRow = typeof backupResultModel.$inferSelect;
