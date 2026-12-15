export type {
  BackupHistory,
  BackupHistoryOptions,
  BackupHistoryQuery,
  BackupRecord,
  BackupStatus,
  HistoryLogger,
} from './types.js';
export { createBackupHistory } from './createBackupHistory.js';
export { SqliteBackupHistory } from './SqliteBackupHistory.js';
export {
  MIGRATIONS_DIR,
  closeHistoryDatabase,
  migrateHistoryDatabase,
  openHistoryDatabase,
  type HistoryDatabase,
} from './database.js';
