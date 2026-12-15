import { readdir, readFile, stat, truncate, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CreateBackupCommandHandler } from '../../../src/backup/application/commands/CreateBackupCommandHandler.js';
import { BackupEngineFactoryImpl } from '../../../src/backup/infrastructure/factories/BackupEngineFactoryImpl.js';
import { RestoreCommandHandler } from '../../../src/restore/application/commands/RestoreCommandHandler.js';
import { RestoreFailedError } from '../../../src/restore/domain/errors/RestoreFailedError.js';
import { RestoreEngineFactoryImpl } from '../../../src/restore/infrastructure/factories/RestoreEngineFactoryImpl.js';
import { CommandExecutorFactoryImpl } from '../../../src/shared/infrastructure/factories/CommandExecutorFactoryImpl.js';
import { makeTempDir, removeDir } from '../../support/fixtures.js';
import {
  backupCommand,
  countItems,
  createTestDatabase,
  dropTestDatabase,
  psql,
  requirePostgres,
  seedItems,
  tableExists,
  target,
} from '../../support/postgres.js';
import { createTestHistory } from '../../support/sqlite.js';
import type { TestHistory } from '../../support/sqlite.js';

// Restore is exercised here only to prove that dumps made by `backup` are usable
// and that damaged dump files are rejected without harming the target database.

beforeAll(async () => {
  await requirePostgres();
});

describe('restore from a dump file (docker mode, real postgres)', () => {
  let database: string;
  let dir: string;
  let history: TestHistory;
  const executors = new CommandExecutorFactoryImpl();
  const silentLogger = { log: () => {} };
  const restoreHandler = new RestoreCommandHandler(
    new RestoreEngineFactoryImpl(silentLogger),
    executors,
    silentLogger,
  );

  const restore = (filePath: string) =>
    restoreHandler.handle({ ...target('docker', database), backupFilePath: filePath });

  const takeBackup = async (): Promise<string> => {
    const backup = new CreateBackupCommandHandler(
      history.repository,
      new BackupEngineFactoryImpl({ log: () => {} }),
      executors,
      { log: () => {} },
    );
    await backup.handle(backupCommand('docker', database, dir));
    const [entry] = await history.repository.find(1, 'success');
    return entry!.getFilePath();
  };

  beforeEach(async () => {
    database = await createTestDatabase();
    await seedItems(database);
    dir = await makeTempDir('casker-pgrestore-');
    history = await createTestHistory();
  });

  afterEach(async () => {
    await history.dispose();
    await dropTestDatabase(database);
    await removeDir(dir);
  });

  it('a backup made by casker restores the lost data', async () => {
    const dump = await takeBackup();
    await psql(database, 'DROP TABLE items');
    expect(await tableExists(database, 'items')).toBe(false);

    await restore(dump);

    expect(await countItems(database)).toBe(3);
    expect(await psql(database, `SELECT name FROM items WHERE id = 2`)).toBe('beta');
  });

  it('restoring over existing data replaces it with the dump content', async () => {
    const dump = await takeBackup();
    await psql(
      database,
      `INSERT INTO items VALUES (4, 'delta'); UPDATE items SET name = 'changed' WHERE id = 1`,
    );

    await restore(dump);

    expect(await countItems(database)).toBe(3);
    expect(await psql(database, `SELECT name FROM items WHERE id = 1`)).toBe('alpha');
  });

  it('restoring does not modify the dump file', async () => {
    const dump = await takeBackup();
    const before = await readFile(dump);

    await restore(dump);

    expect((await readFile(dump)).equals(before)).toBe(true);
  });

  describe('damaged dump files', () => {
    it('a dump file that does not exist is rejected', async () => {
      await expect(restore(join(dir, 'missing.dump'))).rejects.toBeInstanceOf(RestoreFailedError);
    });

    it('a file of garbage is rejected and the database keeps its data', async () => {
      const garbage = join(dir, 'garbage.dump');
      await writeFile(garbage, 'this is definitely not a pg_dump archive');

      await expect(restore(garbage)).rejects.toBeInstanceOf(RestoreFailedError);

      expect(await countItems(database)).toBe(3);
    });

    it('an empty file is rejected and the database keeps its data', async () => {
      const empty = join(dir, 'empty.dump');
      await writeFile(empty, '');

      await expect(restore(empty)).rejects.toBeInstanceOf(RestoreFailedError);

      expect(await countItems(database)).toBe(3);
    });

    it('a truncated dump is rejected and the database keeps its data', async () => {
      const dump = await takeBackup();
      const size = (await stat(dump)).size;
      await truncate(dump, Math.floor(size / 2));

      await expect(restore(dump)).rejects.toBeInstanceOf(RestoreFailedError);

      expect(await countItems(database)).toBe(3);
    });

    it('a rejected restore leaves no stray files next to the dump', async () => {
      const garbage = join(dir, 'garbage.dump');
      await writeFile(garbage, 'nope');

      await restore(garbage).catch(() => undefined);

      expect(await readdir(dir)).toEqual(['garbage.dump']);
    });
  });
});
