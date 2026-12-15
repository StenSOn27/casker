import { describe, expect, it } from 'vitest';
import { BackupFailedError } from '../../../src/backup/domain/errors/BackupFailedError.js';
import { HistoryWriteError } from '../../../src/backup/domain/errors/HistoryWriteError.js';
import { ConnectionFailedError } from '../../../src/connection/domain/errors/ConnectionFailedError.js';
import { RestoreFailedError } from '../../../src/restore/domain/errors/RestoreFailedError.js';
import { UnsupportedDatabaseError } from '../../../src/shared/domain/errors/DatabaseErrors.js';

// The CLI prints name and message to stderr, so both are part of its output contract.
// Errors are built inside each test so the mutation run can attribute coverage to it.
describe('domain errors', () => {
  it.each([
    ['BackupFailedError', () => new BackupFailedError('boom', 'f'), 'Backup failed: boom'],
    [
      'HistoryWriteError',
      () => new HistoryWriteError('/b/x.dump', 'disk full'),
      'Backup file created at /b/x.dump, but saving it to history failed: disk full',
    ],
    ['RestoreFailedError', () => new RestoreFailedError('boom'), 'Restore failed: boom'],
    ['ConnectionFailedError', () => new ConnectionFailedError('boom'), 'Connection failed: boom'],
    [
      'UnsupportedDatabaseError',
      () => new UnsupportedDatabaseError('mysql'),
      'Unsupported database type: mysql',
    ],
  ])('%s has its name and message', (name, create, message) => {
    const error = create();

    expect(error.name).toBe(name);
    expect(error.message).toBe(message);
  });
});
