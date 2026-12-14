import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateBackupCommandHandler } from '../../../src/backup/application/commands/CreateBackupCommandHandler.js';
import { BackupFailedError } from '../../../src/backup/domain/errors/BackupFailedError.js';
import { BackupEngineFactoryImpl } from '../../../src/backup/infrastructure/factories/BackupEngineFactoryImpl.js';
import { CommandExecutorFactoryImpl } from '../../../src/shared/infrastructure/factories/CommandExecutorFactoryImpl.js';
import { makeTempDir, removeDir } from '../../support/fixtures.js';
import {
  backupCommand,
  containerHostname,
  createTestDatabase,
  dropTestDatabase,
  hasLocalTool,
  listDump,
  pgSettings,
  requirePostgres,
  seedItems,
} from '../../support/postgres.js';
import type { Mode } from '../../support/postgres.js';
import { createTestHistory } from '../../support/sqlite.js';
import type { TestHistory } from '../../support/sqlite.js';

/** Every file below `dir` with its content, for "nothing was touched" assertions. */
async function snapshot(dir: string, base = dir): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const name of await readdir(dir)) {
    const path = join(dir, name);
    if ((await stat(path)).isDirectory()) Object.assign(result, await snapshot(path, base));
    else result[path.slice(base.length)] = (await readFile(path)).toString('base64');
  }
  return result;
}

const FOREIGN_FILES = {
  'notes.txt': 'my own notes, not a backup',
  'postgresql-other-2020-01-01T00-00-00-000Z.dump': 'an older backup of someone else',
  [join('keep', 'data.bin')]: 'binary-ish \u0000\u0001 content',
};

async function seedForeignFiles(dir: string): Promise<void> {
  for (const [relative, content] of Object.entries(FOREIGN_FILES)) {
    const path = join(dir, relative);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, content);
  }
}

const DUMP_NAME =
  /^postgresql-casker_it_[0-9a-f]+-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.dump$/;

const MODES: Mode[] = ['local', 'docker'];

beforeAll(async () => {
  await requirePostgres();
});

for (const mode of MODES) {
  const skipLocal = mode === 'local' && !hasLocalTool('pg_dump');
  if (skipLocal) console.warn('pg_dump is not installed on this machine: local mode tests skipped');
  const suite = skipLocal ? describe.skip : describe;

  suite(`create backup of a real postgres (${mode} mode)`, () => {
    let database: string;
    let outDir: string;
    let history: TestHistory;
    let handler: CreateBackupCommandHandler;

    const run = (overrides = {}) =>
      handler.handle(backupCommand(mode, database, outDir, overrides));
    const attempt = (command = backupCommand(mode, database, outDir)) =>
      handler.handle(command).then(
        () => undefined,
        (error: unknown) => error,
      );

    beforeEach(async () => {
      database = await createTestDatabase();
      await seedItems(database);
      outDir = await makeTempDir('casker-pgbackup-');
      history = await createTestHistory();
      handler = new CreateBackupCommandHandler(
        history.repository,
        new BackupEngineFactoryImpl({ log: () => {} }),
        new CommandExecutorFactoryImpl(),
        { log: () => {} },
      );
      // the only way to authenticate for host connections today (see audit G1)
      if (mode === 'local') vi.stubEnv('PGPASSWORD', pgSettings().password);
    });

    afterEach(async () => {
      vi.useRealTimers();
      vi.unstubAllEnvs();
      await history.dispose();
      await dropTestDatabase(database);
      await removeDir(outDir);
    });

    /** Shared expectations for every kind of failed backup. */
    async function expectRecordedFailure(error: unknown, before: Record<string, string> = {}) {
      expect(error).toBeInstanceOf(BackupFailedError);

      expect(await snapshot(outDir)).toEqual(before); // no partial dump left, nothing else touched

      const entries = await history.repository.getAll();
      expect(entries).toHaveLength(1);
      const [entry] = entries;
      expect(entry?.getStatus()).toBe('failed');
      expect(entry?.getSizeBytes()).toBe(0);
      expect(entry?.getName()).toBe(database);
      expect(entry?.getDriverType()).toBe('postgresql');
      expect(entry?.getErrorMessage()).toMatch(/exited with code \d+/);
      expect(entry?.getFilePath().startsWith(outDir)).toBe(true);
      expect(basename(entry!.getFilePath())).toMatch(DUMP_NAME);
    }

    describe('success', () => {
      it('creates a readable custom-format dump containing the data', async () => {
        const id = await run();

        const [entry] = await history.repository.getAll();
        expect(entry?.getId()).toBe(id);
        const listing = await listDump(entry!.getFilePath());
        expect(listing).toContain('TABLE DATA public items');
      });

      it('names the file <type>-<database>-<timestamp>.dump in the output dir', async () => {
        await run();

        const files = await readdir(outDir);
        expect(files).toHaveLength(1);
        expect(files[0]).toMatch(DUMP_NAME);
      });

      it('records one success entry with the real size, database name and path', async () => {
        await run();

        const entries = await history.repository.getAll();
        expect(entries).toHaveLength(1);
        const [entry] = entries;
        expect(entry?.getStatus()).toBe('success');
        expect(entry?.getName()).toBe(database);
        expect(entry?.getErrorMessage()).toBeUndefined();
        expect(entry!.getSizeBytes()).toBeGreaterThan(0);
        expect(entry!.getSizeBytes()).toBe((await stat(entry!.getFilePath())).size);
        expect(entry!.getFilePath().startsWith(outDir)).toBe(true);
      });

      it('creates the output directory with its parents when it is missing', async () => {
        const nested = join(outDir, 'a', 'b');

        await handler.handle(backupCommand(mode, database, nested));

        expect(await readdir(nested)).toHaveLength(1);
      });

      it('leaves unrelated files in the output directory untouched', async () => {
        await seedForeignFiles(outDir);
        const before = await snapshot(outDir);

        await run();

        const after = await snapshot(outDir);
        for (const [path, content] of Object.entries(before)) expect(after[path]).toBe(content);
        expect(Object.keys(after)).toHaveLength(Object.keys(before).length + 1);
      });

      it('two backups in a row give two files and two entries', async () => {
        await run();
        await new Promise((resolve) => setTimeout(resolve, 5)); // distinct millisecond in the name
        await run();

        expect(await readdir(outDir)).toHaveLength(2);
        expect(await history.repository.getAll()).toHaveLength(2);
      });
    });

    describe('failure', () => {
      it('a database that does not exist fails and is recorded', async () => {
        const missing = `casker_missing_${Date.now()}`;
        const command = backupCommand(mode, missing, outDir);

        const error = await attempt(command);

        expect(error).toBeInstanceOf(BackupFailedError);
        expect(await readdir(outDir)).toEqual([]);
        const [entry] = await history.repository.getAll();
        expect(entry?.getStatus()).toBe('failed');
        expect(entry?.getName()).toBe(missing);
        expect(entry?.getSizeBytes()).toBe(0);
        expect(entry?.getErrorMessage()).toMatch(/exited with code \d+/);
      });

      it('an unreachable port fails and is recorded', async () => {
        const error = await attempt(
          backupCommand(mode, database, outDir, { host: '127.0.0.1', port: 1 }),
        );

        await expectRecordedFailure(error);
      });

      it('an unknown host fails and is recorded', async () => {
        const error = await attempt(
          backupCommand(mode, database, outDir, { host: 'casker-no-such-host.invalid' }),
        );

        await expectRecordedFailure(error);
      });

      it('a wrong password fails and is recorded', async () => {
        const wrong = 'definitely-the-wrong-password';
        if (mode === 'local') vi.stubEnv('PGPASSWORD', wrong);
        // inside the container 127.0.0.1 is trusted, its own hostname is not
        const host = mode === 'docker' ? await containerHostname() : '127.0.0.1';

        const error = await attempt(
          backupCommand(mode, database, outDir, { password: wrong, host }),
        );

        await expectRecordedFailure(error);
      });

      it('a failed backup does not touch unrelated files', async () => {
        await seedForeignFiles(outDir);
        const before = await snapshot(outDir);

        const error = await attempt(backupCommand(mode, database, outDir, { port: 1 }));

        expect(error).toBeInstanceOf(BackupFailedError);
        expect(await snapshot(outDir)).toEqual(before);
      });

      it('a failed backup is recorded, a following good one succeeds independently', async () => {
        await attempt(backupCommand(mode, database, outDir, { port: 1 }));
        await run();

        const statuses = (await history.repository.find(10)).map((e) => e.getStatus());
        expect(statuses.sort()).toEqual(['failed', 'success']);
        expect(await readdir(outDir)).toHaveLength(1);
      });

      it('a failed attempt never creates a success entry', async () => {
        await attempt(backupCommand(mode, database, outDir, { port: 1 }));

        expect(await history.repository.find(10, 'success')).toEqual([]);
      });
    });

    describe('dump file already exists', () => {
      const FIXED_NAME = (db: string) => `postgresql-${db}-2026-11-24T12-00-00-000Z.dump`;

      async function seedExistingBackup(): Promise<string> {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-24T12:00:00.000Z'));
        const existing = join(outDir, FIXED_NAME(database));
        await writeFile(existing, 'EARLIER-BACKUP-DO-NOT-LOSE');
        return existing;
      }

      it('refuses to overwrite it and records the failed attempt', async () => {
        await seedExistingBackup();

        const error = await attempt();

        expect(error).toBeInstanceOf(BackupFailedError);
        const entries = await history.repository.getAll();
        expect(entries).toHaveLength(1);
        expect(entries[0]?.getStatus()).toBe('failed');
        expect(entries[0]?.getSizeBytes()).toBe(0);
      });

      // KNOWN DEFECT (audit A-02): the engine's catch deletes the pre-existing file.
      // Remove `.fails` once fixed.
      it.fails('keeps the existing file exactly as it was', async () => {
        const existing = await seedExistingBackup();

        await attempt();

        expect(existsSync(existing)).toBe(true);
        expect(await readFile(existing, 'utf8')).toBe('EARLIER-BACKUP-DO-NOT-LOSE');
      });

      it('does not create a second file next to it', async () => {
        await seedExistingBackup();

        await attempt();

        const files = await readdir(outDir);
        expect(files.filter((f) => f !== FIXED_NAME(database))).toEqual([]);
      });
    });

    describe('password handling', () => {
      // The local-mode twin of this test (password from the connection, no PGPASSWORD)
      // is not run here: pg_dump then waits for an interactive "Password:" prompt and
      // hangs. It is covered at builder level in PostgresBackupCommandBuilder.unit.test.ts.
      if (mode === 'docker') {
        // KNOWN DEFECT (audit A-01): the password never reaches pg_dump inside the container.
        // Remove `.fails` once fixed.
        it.fails('uses the password of the connection for a non-trusted host', async () => {
          await run({ password: pgSettings().password, host: await containerHostname() });

          expect((await history.repository.getAll())[0]?.getStatus()).toBe('success');
        });
      }
    });

    if (mode === 'docker') {
      describe('container', () => {
        it('a container that does not exist fails and is recorded', async () => {
          await seedForeignFiles(outDir);
          const before = await snapshot(outDir);
          const command = backupCommand('docker', database, outDir);
          command.execution = { mode: 'docker', container: 'casker-no-such-container' };

          const error = await attempt(command);

          await expectRecordedFailure(error, before);
        });
      });
    }
  });
}
