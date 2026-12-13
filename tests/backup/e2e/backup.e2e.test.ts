import { existsSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_ID_OUTPUT,
  availableModes,
  backupFlags,
  connectionFlags,
  createSandbox,
  modeEnv,
} from '../../support/cli.js';
import type { CliSandbox } from '../../support/cli.js';
import {
  createTestDatabase,
  dropTestDatabase,
  listDump,
  requirePostgres,
  seedItems,
} from '../../support/postgres.js';

const DUMP_NAME =
  /^postgresql-casker_it_[0-9a-f]+-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.dump$/;

beforeAll(async () => {
  await requirePostgres();
});

for (const mode of availableModes()) {
  describe(`casker backup (${mode} mode)`, () => {
    let sandbox: CliSandbox;
    let database: string;
    let outDir: string;

    const backup = (flags: string[], env: Record<string, string> = {}) =>
      sandbox.run(['backup', ...flags], { ...modeEnv(mode), ...env });

    beforeEach(async () => {
      sandbox = await createSandbox();
      database = await createTestDatabase();
      await seedItems(database);
      outDir = join(sandbox.workDir, 'dumps');
    });

    afterEach(async () => {
      await dropTestDatabase(database);
      await sandbox.dispose();
    });

    describe('success', () => {
      it('prints the backup id, exits 0 and writes nothing to stderr', async () => {
        const result = await backup(backupFlags(mode, database, outDir));

        expect(result.code).toBe(0);
        expect(result.stdout).toMatch(BACKUP_ID_OUTPUT);
        expect(result.stderr).toBe('');
      });

      it('creates one readable custom-format dump with the data in the output dir', async () => {
        await backup(backupFlags(mode, database, outDir));

        const files = await readdir(outDir);
        expect(files).toHaveLength(1);
        expect(files[0]).toMatch(DUMP_NAME);
        expect(await listDump(join(outDir, files[0]!))).toContain('TABLE DATA public items');
      });

      it('creates missing output directories (-o a/b/c)', async () => {
        const nested = join(outDir, 'a', 'b', 'c');

        const result = await backup(backupFlags(mode, database, nested));

        expect(result.code).toBe(0);
        expect(await readdir(nested)).toHaveLength(1);
      });

      it('defaults the output directory to ./backups in the working directory', async () => {
        const result = await backup(backupFlags(mode, database));

        expect(result.code).toBe(0);
        expect(await readdir(join(sandbox.workDir, 'backups'))).toHaveLength(1);
      });

      it('records one success entry with the printed id, real size and database name', async () => {
        const result = await backup(backupFlags(mode, database, outDir));
        const printedId = BACKUP_ID_OUTPUT.exec(result.stdout)![1];

        const history = await sandbox.history();
        expect(history).toHaveLength(1);
        const [entry] = history;
        expect(entry?.id).toBe(printedId);
        expect(entry?.status).toBe('success');
        expect(entry?.name).toBe(database);
        expect(entry?.driverType).toBe('postgresql');
        expect(entry?.errorMessage).toBeUndefined();
        expect(basename(entry!.filePath)).toMatch(DUMP_NAME);
        expect(entry?.sizeBytes).toBe((await stat(entry!.filePath)).size);
        expect(entry!.sizeBytes).toBeGreaterThan(0);
      });

      it('two consecutive backups give two files and two history entries', async () => {
        await backup(backupFlags(mode, database, outDir));
        await backup(backupFlags(mode, database, outDir));

        expect(await readdir(outDir)).toHaveLength(2);
        expect(await sandbox.history()).toHaveLength(2);
      });
    });

    describe('failure', () => {
      async function expectFailed(flags: string[], stderrPart: RegExp | string, env = {}) {
        const result = await backup(flags, env);

        expect(result.code).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('BackupFailedError');
        expect(result.stderr).toMatch(stderrPart);
        expect(existsSync(outDir) ? await readdir(outDir) : []).toEqual([]);
        return result;
      }

      it('a database that does not exist: exit 1, tool error on stderr, no file, failed entry', async () => {
        await expectFailed(
          backupFlags(mode, 'casker_missing_db', outDir),
          /database "casker_missing_db" does not exist/,
        );

        const [entry, ...rest] = await sandbox.history();
        expect(rest).toEqual([]);
        expect(entry?.status).toBe('failed');
        expect(entry?.sizeBytes).toBe(0);
        expect(entry?.name).toBe('casker_missing_db');
        expect(entry?.errorMessage).toMatch(/exited with code \d+/);
      });

      it('an unreachable port: exit 1, no file, failed entry', async () => {
        await expectFailed(backupFlags(mode, database, outDir, { port: 1 }), /refused|connect/i);

        expect((await sandbox.history()).map((e) => e.status)).toEqual(['failed']);
      });

      it('an unknown host: exit 1, no file, failed entry', async () => {
        await expectFailed(
          backupFlags(mode, database, outDir, { host: 'casker-no-such-host.invalid' }),
          /translate host name|resolve/i,
        );

        expect((await sandbox.history()).map((e) => e.status)).toEqual(['failed']);
      });

      it('a wrong password: exit 1, no file, failed entry', async () => {
        // inside the container 127.0.0.1 is trusted, so use its (password protected) hostname
        const host = mode === 'docker' ? await containerHost() : '127.0.0.1';
        await expectFailed(
          backupFlags(mode, database, outDir, { host, password: 'definitely-wrong' }),
          /password/i,
          mode === 'local' ? { PGPASSWORD: 'definitely-wrong' } : {},
        );

        expect((await sandbox.history()).map((e) => e.status)).toEqual(['failed']);
      });

      it('a failed backup leaves unrelated files in the output directory alone', async () => {
        const { mkdir, writeFile, readFile } = await import('node:fs/promises');
        await mkdir(outDir, { recursive: true });
        const foreign = join(outDir, 'keep-me.txt');
        await writeFile(foreign, 'precious');

        await backup(backupFlags(mode, 'casker_missing_db', outDir));

        expect(await readFile(foreign, 'utf8')).toBe('precious');
        expect(await readdir(outDir)).toEqual(['keep-me.txt']);
      });

      it('a failure does not stop the next backup from succeeding', async () => {
        await backup(backupFlags(mode, 'casker_missing_db', outDir));
        const ok = await backup(backupFlags(mode, database, outDir));

        expect(ok.code).toBe(0);
        const statuses = (await sandbox.history()).map((e) => e.status).sort();
        expect(statuses).toEqual(['failed', 'success']);
      });

      if (mode === 'docker') {
        it('a container that does not exist: exit 1, no file, failed entry', async () => {
          const result = await backup(
            backupFlags(mode, database, outDir, { container: 'casker-no-such-container' }),
          );

          expect(result.code).toBe(1);
          expect(result.stdout).toBe('');
          expect(result.stderr).toContain('No such container');
          expect(result.stderr).toContain('BackupFailedError');
          expect((await sandbox.history()).map((e) => e.status)).toEqual(['failed']);
        });
      }
    });
  });
}

async function containerHost(): Promise<string> {
  const { containerHostname } = await import('../../support/postgres.js');
  return containerHostname();
}

describe('casker backup: flag validation (nothing is executed or recorded)', () => {
  let sandbox: CliSandbox;

  beforeEach(async () => {
    sandbox = await createSandbox();
  });

  afterEach(async () => {
    await sandbox.dispose();
  });

  // A container that does not exist makes any call that is NOT rejected by flag validation
  // fail fast, instead of waiting for a database password prompt.
  const base = () => connectionFlags('docker', 'shop', { container: 'casker-no-such-container' });
  const without = (short: string) => {
    const flags = base();
    const index = flags.indexOf(short);
    return [...flags.slice(0, index), ...flags.slice(index + 2)];
  };
  const withPort = (value: string) => [...without('-p'), `--port=${value}`];
  const withValue = (short: string, value: string) => {
    const flags = base();
    flags[flags.indexOf(short) + 1] = value;
    return flags;
  };

  async function expectRejected(flags: string[], stderrPart?: RegExp | string) {
    const result = await sandbox.run(['backup', ...flags, '-o', 'dumps']);

    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    if (stderrPart) expect(result.stderr).toMatch(stderrPart);
    expect(await sandbox.history()).toEqual([]);
    expect(existsSync(join(sandbox.workDir, 'dumps'))).toBe(false);
  }

  it.each([
    ['-t', 'type'],
    ['-h', 'host'],
    ['-p', 'port'],
    ['-U', 'username'],
    ['-d', 'database'],
    ['-e', 'execution'],
  ])('a call without %s exits 2 and names the missing flag %s', async (short, name) => {
    await expectRejected(without(short), `Missing required flag ${name}`);
  });

  it.each(['abc', '54.32', '5432abc'])('a non-integer port %j exits 2', async (port) => {
    await expectRejected(withPort(port), 'Expected an integer');
  });

  it('an unknown flag exits 2', async () => {
    await expectRejected([...base(), '--bogus'], /Nonexistent flag: --bogus/);
  });

  it('an unsupported database type fails with UnsupportedDatabaseError and records nothing', async () => {
    const result = await sandbox.run(['backup', ...withValue('-t', 'mysql'), '-o', 'dumps']);

    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Unsupported database type: mysql');
    expect(existsSync(join(sandbox.workDir, 'dumps'))).toBe(false);
  });

  // KNOWN DEFECT (audit A-04): the container constraint never requires the flag.
  // Remove `.fails` once fixed.
  it.fails(
    '-e docker without -c is rejected before running (exit 2, nothing recorded)',
    async () => {
      await expectRejected(connectionFlags('docker', 'shop', { container: null }), /container/i);
    },
  );

  // KNOWN DEFECT (audit A-03): the port range is not validated.
  // Remove `.fails` once fixed.
  it.fails.each(['0', '-1', '65536', '99999'])(
    'port %s is rejected before running (exit 2, nothing recorded)',
    async (port) => {
      await expectRejected(withPort(port));
    },
  );

  // KNOWN DEFECT (audit A-03): blank host is not validated.
  // Remove `.fails` once fixed.
  it.fails.each(['', ' ', '   '])(
    'host %j is rejected before running (exit 2, nothing recorded)',
    async (host) => {
      await expectRejected(withValue('-h', host));
    },
  );

  // KNOWN DEFECT (audit A-03): blank database name is not validated.
  // Remove `.fails` once fixed.
  it.fails.each(['', ' ', '   '])(
    'database name %j is rejected before running (exit 2, nothing recorded)',
    async (database) => {
      await expectRejected(withValue('-d', database));
    },
  );

  // KNOWN DEFECT (audit A-05): any --type string passes flag parsing.
  // Remove `.fails` once fixed.
  it.fails('an unknown database type is rejected as a flag error', async () => {
    await expectRejected(withValue('-t', 'oracle'));
  });

  // KNOWN DEFECT (audit A-05): any --execution string passes flag parsing.
  // Remove `.fails` once fixed.
  it.fails('an unknown execution target is rejected as a flag error', async () => {
    await expectRejected(withValue('-e', 'kubernetes'));
  });
});
