import { userInfo } from 'node:os';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  availableModes,
  connectionFlags,
  createSandbox,
  modeEnv,
  processLogLines,
} from '../../support/cli.js';
import type { CliSandbox } from '../../support/cli.js';
import { pgSettings, requirePostgres } from '../../support/postgres.js';

const DB = () => pgSettings().adminDatabase;

beforeAll(async () => {
  await requirePostgres();
});

for (const mode of availableModes()) {
  describe(`casker connection (${mode} mode)`, () => {
    let sandbox: CliSandbox;
    const connection = (args: string[] = connectionFlags(mode, DB())) =>
      sandbox.run(['connection', ...args], modeEnv(mode));

    beforeEach(async () => {
      sandbox = await createSandbox();
    });

    afterEach(async () => {
      await sandbox.dispose();
    });

    it('prints OK and exits 0 when the server accepts connections', async () => {
      const result = await connection();

      expect(result.code).toBe(0);
      expect(result.stdout).toBe('OK\n');
      const logs = processLogLines(result.stderr);
      expect(logs.map((l) => l.message)).toEqual([
        expect.stringMatching(/^connection check started host=\S+ port=\d+$/),
        'probe started',
        'probe finished',
        'connection check finished status=ok',
      ]);
      expect(new Set(logs.map((l) => l.id)).size).toBe(1);
      expect(new Set(logs.map((l) => l.user))).toEqual(new Set([userInfo().username]));
    });

    it('still prints OK for a wrong password, user and database (the check does not authenticate)', async () => {
      const result = await connection(
        connectionFlags(mode, 'no_such_database', { username: 'nobody', password: 'wrong' }),
      );

      expect(result.code).toBe(0);
      expect(result.stdout).toBe('OK\n');
    });

    it('exits 1 with ConnectionFailedError and the tool exit code when nothing listens on the port', async () => {
      const result = await connection(connectionFlags(mode, DB(), { port: 1 }));

      expect(result.code).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('ConnectionFailedError');
      expect(result.stderr).toMatch(/Connection failed: .*exited with code 2/);
      expect(result.stderr).toContain('probe failed');
      expect(result.stderr).toContain('connection check finished status=failed');
    });

    it('exits 1 for a host name that does not resolve', async () => {
      const result = await connection(
        connectionFlags(mode, DB(), { host: 'casker-no-such-host.invalid' }),
      );

      expect(result.code).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('ConnectionFailedError');
    });

    it('has no side effects: no history entry and no files', async () => {
      await connection();

      expect(await sandbox.history()).toEqual([]);
      const { readdir } = await import('node:fs/promises');
      expect(await readdir(sandbox.workDir)).toEqual([]);
    });

    if (mode === 'docker') {
      it('exits 1 when the container does not exist', async () => {
        const result = await connection(
          connectionFlags(mode, DB(), { container: 'casker-no-such-container' }),
        );

        expect(result.code).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('No such container');
        expect(result.stderr).toContain('ConnectionFailedError');
      });

      it('rejects -e docker without -c before running anything', async () => {
        const result = await connection(connectionFlags(mode, DB(), { container: null }));

        expect(result.code).toBe(2);
        expect(result.stdout).toBe('');
        expect(result.stderr).toMatch(/container/i);
      });
    }
  });
}

describe('casker connection: flag validation', () => {
  let sandbox: CliSandbox;

  beforeEach(async () => {
    sandbox = await createSandbox();
  });

  afterEach(async () => {
    await sandbox.dispose();
  });

  const full = () => connectionFlags('local', 'shop');
  const without = (short: string) => {
    const flags = full();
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
  ])('a call without %s exits 2 and names the missing flag %s', async (short, name) => {
    const result = await sandbox.run(['connection', ...without(short)]);

    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(`Missing required flag ${name}`);
  });

  it.each(['abc', '54.32', '5432abc'])('a non-integer port %j exits 2', async (port) => {
    const result = await sandbox.run(['connection', ...connectionFlags('local', 'shop', { port })]);

    expect(result.code).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Expected an integer');
  });

  it('an unknown flag exits 2', async () => {
    const result = await sandbox.run(['connection', ...full(), '--bogus']);

    expect(result.code).toBe(2);
    expect(result.stderr).toMatch(/Nonexistent flag: --bogus/);
  });

  it('an unsupported database type fails with UnsupportedDatabaseError', async () => {
    const result = await sandbox.run([
      'connection',
      ...connectionFlags('local', 'shop', { type: 'mysql' }),
    ]);

    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Unsupported database type: mysql');
  });

  // KNOWN DEFECT (audit A-05): any --type string passes flag parsing.
  // Remove `.fails` once fixed.
  it.fails('an unknown database type is rejected as a flag error (exit 2)', async () => {
    const result = await sandbox.run([
      'connection',
      ...connectionFlags('local', 'shop', { type: 'oracle' }),
    ]);

    expect(result.code).toBe(2);
  });

  // KNOWN DEFECT (audit A-05): any --execution string passes flag parsing.
  // Remove `.fails` once fixed.
  it.fails('an unknown execution target is rejected as a flag error (exit 2)', async () => {
    const flags = connectionFlags('local', 'shop');
    flags[flags.indexOf('-e') + 1] = 'kubernetes';

    const result = await sandbox.run(['connection', ...flags]);

    expect(result.code).toBe(2);
  });
});
