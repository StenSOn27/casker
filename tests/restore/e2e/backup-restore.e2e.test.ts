import { readFile, readdir } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_ID_OUTPUT,
  availableModes,
  backupFlags,
  createSandbox,
  modeEnv,
  processLogLines,
  restoreFlags,
} from '../../support/cli.js';
import type { CliSandbox } from '../../support/cli.js';
import {
  createTestDatabase,
  dropTestDatabase,
  psql,
  requirePostgres,
  seedItems,
  tableExists,
} from '../../support/postgres.js';

const ORIGINAL = '1:alpha\n2:beta\n3:gamma';

const items = (database: string) =>
  psql(database, `SELECT id || ':' || name FROM items ORDER BY id`);

beforeAll(async () => {
  await requirePostgres();
});

for (const mode of availableModes()) {
  describe(`backup and restore through the CLI (${mode} mode)`, () => {
    let sandbox: CliSandbox;
    let database: string;
    let outDir: string;
    const created: string[] = [];

    const env = () => modeEnv(mode);
    const backup = (db = database) =>
      sandbox.run(['backup', ...backupFlags(mode, db, outDir)], env());
    const restore = (file: string, db = database, flags = restoreFlags(mode, db, file)) =>
      sandbox.run(['restore', ...flags], env());
    const newDatabase = async () => {
      const name = await createTestDatabase();
      created.push(name);
      return name;
    };
    const dumpFile = async () => {
      const [name] = await readdir(outDir);
      return join(outDir, name!);
    };

    beforeEach(async () => {
      sandbox = await createSandbox();
      outDir = join(sandbox.workDir, 'dumps');
      database = await newDatabase();
      await seedItems(database);
    });

    afterEach(async () => {
      await Promise.all(created.splice(0).map(dropTestDatabase));
      await sandbox.dispose();
    });

    it('MAIN SCENARIO: fill the database, back it up, change the data, restore, compare', async () => {
      // 1. the database is filled (beforeEach)
      expect(await items(database)).toBe(ORIGINAL);

      // 2. backup
      const backupResult = await backup();
      expect(backupResult.code).toBe(0);
      expect(backupResult.stdout).toMatch(BACKUP_ID_OUTPUT);
      expect(backupResult.stderr).toContain('backup started');
      expect(backupResult.stderr).toContain('backup saved status=success');
      expect(backupResult.stderr).not.toMatch(/error|failed/i);
      const file = await dumpFile();

      // 3. change the data: update, delete, insert and a brand new table
      await psql(
        database,
        `UPDATE items SET name = 'CHANGED' WHERE id = 1;
         DELETE FROM items WHERE id = 2;
         INSERT INTO items VALUES (4, 'delta'), (5, 'epsilon');
         CREATE TABLE extra (id int)`,
      );
      expect(await items(database)).toBe('1:CHANGED\n3:gamma\n4:delta\n5:epsilon');

      // 4. restore
      const restoreResult = await restore(file);
      expect(restoreResult.code).toBe(0);
      expect(restoreResult.stdout).toBe('Database restored successfully!\n');
      expect(restoreResult.stderr).toMatch(/pg_restore:/); // verbose progress is passed through
      const restoreLogs = processLogLines(restoreResult.stderr);
      expect(restoreLogs.map((l) => l.message)).toEqual([
        `restore started db=${database} file=${file}`,
        `load started file=${file}`,
        'load finished',
        'restore finished status=success',
      ]);
      expect(new Set(restoreLogs.map((l) => l.id)).size).toBe(1);
      expect(new Set(restoreLogs.map((l) => l.user))).toEqual(new Set([userInfo().username]));

      // 5. the data is exactly what was backed up
      expect(await items(database)).toBe(ORIGINAL);
    });

    it('restores a table that was dropped completely', async () => {
      await backup();
      await psql(database, 'DROP TABLE items');
      expect(await tableExists(database, 'items')).toBe(false);

      const result = await restore(await dumpFile());

      expect(result.code).toBe(0);
      expect(await items(database)).toBe(ORIGINAL);
    });

    it('restores into a different, empty database', async () => {
      await backup();
      const other = await newDatabase();

      const result = await restore(await dumpFile(), other);

      expect(result.code).toBe(0);
      expect(await items(other)).toBe(ORIGINAL);
      expect(await items(database)).toBe(ORIGINAL); // the source is untouched
    });

    it('restoring twice in a row gives the same result (--clean --if-exists)', async () => {
      await backup();
      const file = await dumpFile();

      const first = await restore(file);
      await psql(database, `UPDATE items SET name = 'CHANGED' WHERE id = 3`);
      const second = await restore(file);

      expect(first.code).toBe(0);
      expect(second.code).toBe(0);
      expect(await items(database)).toBe(ORIGINAL);
    });

    it('restore does not modify the dump file', async () => {
      await backup();
      const file = await dumpFile();
      const before = await readFile(file);

      await restore(file);

      expect((await readFile(file)).equals(before)).toBe(true);
    });

    it('restore does not write to the backup history', async () => {
      await backup();
      const before = await sandbox.history();

      await restore(await dumpFile());

      expect(await sandbox.history()).toEqual(before);
    });

    it('the backup id printed by backup is the id shown by backup list', async () => {
      const result = await backup();
      const id = BACKUP_ID_OUTPUT.exec(result.stdout)![1];

      const list = await sandbox.run(['backup:list']);

      expect(list.stdout).toContain(id!.slice(0, 8));
    });

    describe('restore failures', () => {
      it('a dump file that does not exist: exit 1, RestoreFailedError, data untouched', async () => {
        const result = await restore(join(sandbox.workDir, 'missing.dump'));

        expect(result.code).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('RestoreFailedError');
        expect(result.stderr).toContain('ENOENT');
        expect(result.stderr).toContain('load failed');
        expect(result.stderr).toContain('restore finished status=failed');
        expect(await items(database)).toBe(ORIGINAL);
      });

      it('a garbage file: exit 1 and the data is untouched', async () => {
        const { writeFile } = await import('node:fs/promises');
        const garbage = join(sandbox.workDir, 'garbage.dump');
        await writeFile(garbage, 'this is not a pg_dump archive');

        const result = await restore(garbage);

        expect(result.code).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('RestoreFailedError');
        expect(result.stderr).toMatch(/pg_restore: error/);
        expect(await items(database)).toBe(ORIGINAL);
      });

      it('an empty file: exit 1 and the data is untouched', async () => {
        const { writeFile } = await import('node:fs/promises');
        const empty = join(sandbox.workDir, 'empty.dump');
        await writeFile(empty, '');

        const result = await restore(empty);

        expect(result.code).toBe(1);
        expect(result.stderr).toContain('RestoreFailedError');
        expect(await items(database)).toBe(ORIGINAL);
      });

      it('a truncated dump: exit 1 and the data is untouched', async () => {
        const { truncate, stat } = await import('node:fs/promises');
        await backup();
        const file = await dumpFile();
        await truncate(file, Math.floor((await stat(file)).size / 2));
        await psql(database, `UPDATE items SET name = 'CHANGED' WHERE id = 1`);

        const result = await restore(file);

        expect(result.code).toBe(1);
        expect(result.stderr).toContain('RestoreFailedError');
        expect(await items(database)).toBe('1:CHANGED\n2:beta\n3:gamma');
      });

      it('a target database that does not exist: exit 1', async () => {
        await backup();

        const result = await restore(await dumpFile(), 'casker_missing_db');

        expect(result.code).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('RestoreFailedError');
        expect(result.stderr).toMatch(/does not exist/);
      });

      it('an unreachable port: exit 1', async () => {
        await backup();

        const result = await restore(
          await dumpFile(),
          database,
          restoreFlags(mode, database, await dumpFile(), { port: 1 }),
        );

        expect(result.code).toBe(1);
        expect(result.stderr).toContain('RestoreFailedError');
      });

      if (mode === 'docker') {
        it('a container that does not exist: exit 1', async () => {
          await backup();
          const file = await dumpFile();

          const result = await restore(
            file,
            database,
            restoreFlags(mode, database, file, { container: 'casker-no-such-container' }),
          );

          expect(result.code).toBe(1);
          expect(result.stderr).toContain('No such container');
          expect(result.stderr).toContain('RestoreFailedError');
        });
      }
    });
  });
}

describe('casker restore: flag validation', () => {
  let sandbox: CliSandbox;

  beforeEach(async () => {
    sandbox = await createSandbox();
  });

  afterEach(async () => {
    await sandbox.dispose();
  });

  const base = () => restoreFlags('local', 'shop', 'dump.file');
  const without = (short: string) => {
    const flags = base();
    const index = flags.indexOf(short);
    return [...flags.slice(0, index), ...flags.slice(index + 2)];
  };

  it.each([
    ['-t', 'type'],
    ['-h', 'host'],
    ['-p', 'port'],
    ['-U', 'username'],
    ['-d', 'database'],
    ['-e', 'execution'],
    ['-f', 'filepath'],
  ])('a call without %s exits 2 and names the missing flag %s', async (short, name) => {
    const result = await sandbox.run(['restore', ...without(short)]);

    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(`Missing required flag ${name}`);
  });

  it('a non-integer port exits 2', async () => {
    const result = await sandbox.run([
      'restore',
      ...restoreFlags('local', 'shop', 'dump.file', { port: 'abc' }),
    ]);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Expected an integer');
  });

  it('an unsupported database type fails with UnsupportedDatabaseError', async () => {
    const result = await sandbox.run([
      'restore',
      ...restoreFlags('local', 'shop', 'dump.file', { type: 'mysql' }),
    ]);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Unsupported database type: mysql');
  });

  it('-e docker without -c is rejected before running (exit 2)', async () => {
    const result = await sandbox.run([
      'restore',
      ...restoreFlags('docker', 'shop', 'dump.file', { container: null }),
    ]);

    expect(result.code).toBe(2);
    expect(result.stderr).toMatch(/container/i);
  });
});
