// SQLite building blocks behind `createBackupHistory`, for callers that need to
// inject their own drizzle handle (package tests, `scripts/perf/explain.js`).
// Not part of the main entry: casker itself uses only `createBackupHistory`.
export { SqliteBackupHistory } from './SqliteBackupHistory.js';
export {
  MIGRATIONS_DIR,
  closeHistoryDatabase,
  migrateHistoryDatabase,
  openHistoryDatabase,
  type HistoryDatabase,
} from './database.js';
