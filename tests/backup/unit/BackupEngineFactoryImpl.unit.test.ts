import { writeFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { BackupEngineFactoryImpl } from '../../../src/backup/infrastructure/factories/BackupEngineFactoryImpl.js';
import { UnsupportedDatabaseError } from '../../../src/shared/domain/errors/DatabaseErrors.js';
import { CommandExecutor } from '../../../src/shared/domain/interfaces/CommandExecutor.js';
import type { CommandSpec } from '../../../src/shared/domain/interfaces/CommandExecutor.js';
import type { DriverType } from '../../../src/shared/domain/value-objects/ConnectionConfig.js';
import { makeTempDir, pgConnection, removeDir } from '../../support/fixtures.js';

/** Pretends to be the native tool: records the command and "writes" the dump. */
class RecordingExecutor extends CommandExecutor {
  readonly specs: CommandSpec[] = [];
  async execute(command: CommandSpec): Promise<void> {
    this.specs.push(command);
    if (command.stdoutFile) await writeFile(command.stdoutFile, 'dump');
  }
}

describe('BackupEngineFactoryImpl', () => {
  it('returns an engine that dumps a postgresql database with pg_dump', async () => {
    const dir = await makeTempDir();
    try {
      const executor = new RecordingExecutor();
      const engine = await new BackupEngineFactoryImpl({ log: () => {} }).create(
        'postgresql',
        executor,
      );

      await engine.backup(pgConnection(), dir);

      expect(executor.specs).toHaveLength(1);
      expect(executor.specs[0]?.bin).toBe('pg_dump');
    } finally {
      await removeDir(dir);
    }
  });

  it('rejects mysql, which has no backup builder yet', async () => {
    await expect(
      new BackupEngineFactoryImpl({ log: () => {} }).create('mysql', new RecordingExecutor()),
    ).rejects.toThrow(UnsupportedDatabaseError);
  });

  it('names the unsupported type in the error message', async () => {
    await expect(
      new BackupEngineFactoryImpl({ log: () => {} }).create('mysql', new RecordingExecutor()),
    ).rejects.toThrow('Unsupported database type: mysql');
  });

  it('rejects a type that does not exist at all', async () => {
    await expect(
      new BackupEngineFactoryImpl({ log: () => {} }).create(
        'oracle' as DriverType,
        new RecordingExecutor(),
      ),
    ).rejects.toThrow('Unsupported database type: oracle');
  });
});
