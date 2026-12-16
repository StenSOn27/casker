import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { drizzle, type NodeSQLiteDatabase } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';

/** Drizzle handle over node:sqlite that {@link SqliteBackupHistory} works with. */
export type HistoryDatabase = NodeSQLiteDatabase & { $client: DatabaseSync };

/**
 * Migrations ship next to `src/` and `dist/` at the package root, so the same
 * relative path works for the sources (tests) and the build.
 */
export const MIGRATIONS_DIR = path.join(import.meta.dirname, '..', 'migrations');

export const DEFAULT_FILE_NAME = 'casker.db';

/** Opens (creating if needed) the history database file. Does not migrate. */
export function openHistoryDatabase(
  dataDir: string,
  fileName: string = DEFAULT_FILE_NAME,
): HistoryDatabase {
  mkdirSync(dataDir, { recursive: true });
  const client = new DatabaseSync(path.join(dataDir, fileName));
  return drizzle({ client });
}

/** Applies pending migrations; already applied ones are skipped. */
export function migrateHistoryDatabase(db: HistoryDatabase): void {
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
}

/** Closes the sqlite connection behind a drizzle handle. */
export function closeHistoryDatabase(db: HistoryDatabase): void {
  db.$client.close();
}
