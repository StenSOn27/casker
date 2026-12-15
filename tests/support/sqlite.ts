import { createBackupHistory, type BackupHistory } from '@casker/backup-history';
import { BackupResultRepositoryImpl } from '../../src/backup/infrastructure/persistance/repositories/BackupResultRepositoryImpl.js';
import { makeTempDir, removeDir } from './fixtures.js';

export interface TestHistory {
  dir: string;
  /** The @casker/backup-history instance behind the repository. */
  history: BackupHistory;
  repository: BackupResultRepositoryImpl;
  /** Closes the sqlite connection and deletes the data dir. Safe to call twice. */
  dispose(): Promise<void>;
}

/**
 * Real sqlite history database (with the real migrations) in its own temp dir.
 * The data dir is injected, so no environment variable is touched.
 */
export async function createTestHistory(dir?: string): Promise<TestHistory> {
  const dataDir = dir ?? (await makeTempDir('casker-history-'));
  const history = createBackupHistory({ dataDir });

  let disposed = false;
  return {
    dir: dataDir,
    history,
    repository: new BackupResultRepositoryImpl(history),
    async dispose() {
      if (disposed) return;
      disposed = true;
      try {
        history.close();
      } catch {
        // already closed by the test itself
      }
      await removeDir(dataDir);
    },
  };
}
