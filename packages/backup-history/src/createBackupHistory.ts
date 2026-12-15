import { closeHistoryDatabase, migrateHistoryDatabase, openHistoryDatabase } from './database.js';
import { SqliteBackupHistory } from './SqliteBackupHistory.js';
import type { BackupHistory, BackupHistoryOptions } from './types.js';

/**
 * Composition root of the package: opens `<dataDir>/<fileName>`, applies the
 * migrations and returns a ready {@link BackupHistory}.
 */
export function createBackupHistory(options: BackupHistoryOptions): BackupHistory {
  const db = openHistoryDatabase(options.dataDir, options.fileName);
  try {
    migrateHistoryDatabase(db);
  } catch (err) {
    closeHistoryDatabase(db);
    throw err;
  }
  return new SqliteBackupHistory(db, options.logger);
}
