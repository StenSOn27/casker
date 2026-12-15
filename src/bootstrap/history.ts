import path from 'node:path';
import {
  DataSource,
  type Database,
} from '../shared/infrastructure/persistance/config/data-source.js';

export const MIGRATIONS_DIR = path.join(
  import.meta.dirname,
  '../backup/infrastructure/persistance/migrations',
);

let dataSource: DataSource | undefined;

/**
 * Opens the backup history database and applies migrations on first use.
 * Only commands that read or write history call this, so the rest of the CLI
 * (`--help`, `--version`, `connection`, `restore`) never loads drizzle or
 * touches the database.
 */
export function getHistoryDatabase(): Database {
  if (!dataSource) {
    const ds = new DataSource();
    ds.initialize();
    ds.runMigrations(MIGRATIONS_DIR);
    dataSource = ds;
  }
  return dataSource.getDatabase();
}
