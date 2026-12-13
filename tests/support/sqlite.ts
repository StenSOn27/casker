import type { DatabaseSync } from 'node:sqlite';
import { BackupResultRepositoryImpl } from '../../src/backup/infrastructure/persistance/repositories/BackupResultRepositoryImpl.js';
import { DataSource } from '../../src/shared/infrastructure/persistance/config/data-source.js';
import { makeTempDir, removeDir } from './fixtures.js';
import { MIGRATIONS_DIR } from '../../src/bootstrap/hooks/init/ApplicationInitialize.js';

export interface TestHistory {
  dir: string;
  dataSource: DataSource;
  repository: BackupResultRepositoryImpl;
  /** Closes the sqlite connection and deletes the data dir. Safe to call twice. */
  dispose(): Promise<void>;
}

/**
 * Real sqlite history database (with the real migrations) in its own temp dir.
 * `CASKER_DATA_DIR` is only touched while the data source is initialised.
 */
export async function createTestHistory(dir?: string): Promise<TestHistory> {
  const dataDir = dir ?? (await makeTempDir('casker-history-'));
  const previous = process.env['CASKER_DATA_DIR'];
  process.env['CASKER_DATA_DIR'] = dataDir;

  const dataSource = new DataSource();
  try {
    dataSource.initialize();
    dataSource.runMigrations(MIGRATIONS_DIR);
  } finally {
    if (previous === undefined) delete process.env['CASKER_DATA_DIR'];
    else process.env['CASKER_DATA_DIR'] = previous;
  }

  let disposed = false;
  return {
    dir: dataDir,
    dataSource,
    repository: new BackupResultRepositoryImpl(dataSource.getDatabase(), { log: () => {} }),
    async dispose() {
      if (disposed) return;
      disposed = true;
      try {
        closeDataSource(dataSource);
      } catch {
        // already closed by the test itself
      }
      await removeDir(dataDir);
    },
  };
}

export function closeDataSource(dataSource: DataSource): void {
  (dataSource.getDatabase() as unknown as { $client: DatabaseSync }).$client.close();
}
