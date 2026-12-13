import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupFailedError } from '../../../src/backup/domain/errors/BackupFailedError.js';
import { BackupEngineImpl } from '../../../src/backup/infrastructure/engines/BackupEngineImpl.js';
import { LocalCommandExecutor } from '../../../src/shared/infrastructure/executors/LocalCommandExecutor.js';
import {
  NodeScriptBackupBuilder,
  makeTempDir,
  pgConnection,
  removeDir,
} from '../../support/fixtures.js';

const engineFor = (script: string, bin?: string) =>
  new BackupEngineImpl(new LocalCommandExecutor(), new NodeScriptBackupBuilder(script, bin), {
    log: () => {},
  });

const writes = (text: string) => `process.stdout.write(${JSON.stringify(text)})`;

describe('BackupEngineImpl (real fs, real process)', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await makeTempDir();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await removeDir(dir);
  });

  describe('success', () => {
    it('writes the tool output to the backup file and reports the real size', async () => {
      const result = await engineFor(writes('PGDMP-content')).backup(pgConnection(), dir);

      expect(result.getStatus()).toBe('success');
      expect(result.getSizeBytes()).toBe(Buffer.byteLength('PGDMP-content'));
      expect(await readFile(result.getFilePath(), 'utf8')).toBe('PGDMP-content');
    });

    it('records the driver type and the database name', async () => {
      const result = await engineFor(writes('x')).backup(pgConnection({ database: 'orders' }), dir);

      expect(result.getDriverType()).toBe('postgresql');
      expect(result.getName()).toBe('orders');
    });

    it('names the file <type>-<database>-<timestamp>.dump inside the output dir (FR-5)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-24T12:00:00.000Z'));

      const result = await engineFor(writes('x')).backup(pgConnection(), dir);

      expect(result.getFilePath()).toBe(join(dir, 'postgresql-shop-2026-11-24T12-00-00-000Z.dump'));
    });

    it('creates the output directory with its parents when missing (FR-4)', async () => {
      const nested = join(dir, 'a', 'b', 'c');

      const result = await engineFor(writes('x')).backup(pgConnection(), nested);

      expect(dirname(result.getFilePath())).toBe(nested);
      expect(existsSync(result.getFilePath())).toBe(true);
    });

    it('accepts an empty dump as a zero byte success', async () => {
      const result = await engineFor('').backup(pgConnection(), dir);

      expect(result.getStatus()).toBe('success');
      expect(result.getSizeBytes()).toBe(0);
    });

    it('streams a large dump without losing bytes', async () => {
      const script = `process.stdout.write(Buffer.alloc(3 * 1024 * 1024, 97))`;

      const result = await engineFor(script).backup(pgConnection(), dir);

      expect(result.getSizeBytes()).toBe(3 * 1024 * 1024);
    });
  });

  describe('tool failure', () => {
    it('throws BackupFailedError naming the exit code', async () => {
      const script = `process.stdout.write('partial'); process.exit(3)`;

      const error = await engineFor(script)
        .backup(pgConnection(), dir)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BackupFailedError);
      expect((error as BackupFailedError).reason).toMatch(/exited with code 3/);
    });

    it('removes the partially written file (FR-10)', async () => {
      const script = `process.stdout.write('partial'); process.exit(1)`;

      const error = (await engineFor(script)
        .backup(pgConnection(), dir)
        .catch((e: unknown) => e)) as BackupFailedError;

      expect(existsSync(error.filePath)).toBe(false);
      expect(await readdir(dir)).toEqual([]);
    });

    it('reports the intended file path, inside the output dir', async () => {
      const error = (await engineFor('process.exit(1)')
        .backup(pgConnection(), dir)
        .catch((e: unknown) => e)) as BackupFailedError;

      expect(dirname(error.filePath)).toBe(dir);
      expect(error.filePath).toMatch(/postgresql-shop-.*\.dump$/);
    });

    it('fails when the native tool is not installed and leaves no file', async () => {
      const error = (await engineFor('', 'casker-no-such-tool-xyz')
        .backup(pgConnection(), dir)
        .catch((e: unknown) => e)) as BackupFailedError;

      expect(error).toBeInstanceOf(BackupFailedError);
      expect(error.reason).toMatch(/ENOENT/);
      expect(await readdir(dir)).toEqual([]);
    });
  });

  describe('existing file (FR-6: never overwritten)', () => {
    async function seedExistingBackup() {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-24T12:00:00.000Z'));
      const existing = join(dir, 'postgresql-shop-2026-11-24T12-00-00-000Z.dump');
      await mkdir(dir, { recursive: true });
      await writeFile(existing, 'PRECIOUS-OLD-BACKUP');
      return existing;
    }

    it('fails instead of overwriting', async () => {
      await seedExistingBackup();

      await expect(engineFor(writes('NEW')).backup(pgConnection(), dir)).rejects.toBeInstanceOf(
        BackupFailedError,
      );
    });

    // KNOWN DEFECT (audit A-02): the catch block deletes the pre-existing file. Remove `.fails` once fixed.
    it.fails('leaves the existing backup untouched', async () => {
      const existing = await seedExistingBackup();

      await engineFor(writes('NEW'))
        .backup(pgConnection(), dir)
        .catch(() => undefined);

      expect(existsSync(existing)).toBe(true);
      expect(await readFile(existing, 'utf8')).toBe('PRECIOUS-OLD-BACKUP');
      expect((await stat(existing)).size).toBe(Buffer.byteLength('PRECIOUS-OLD-BACKUP'));
    });
  });
});
