import { Config } from '@oclif/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CreateBackupCommand } from '../../../src/backup/application/commands/CreateBackupCommand.js';
import CreateBackupCliCommand from '../../../src/backup/presentation/cli/CreateBackupCliCommand.js';
import type { Handler } from '../../../src/shared/application/handlers/Handler.js';

let config: Config;

beforeAll(async () => {
  config = await Config.load(process.cwd());
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Runs the real oclif command with a fake handler; returns what the handler got. */
async function runBackup(argv: string[], handlerResult: string | Error = 'backup-id-1') {
  const handle = vi.fn(async (input: CreateBackupCommand) => {
    void input;
    if (handlerResult instanceof Error) throw handlerResult;
    return handlerResult;
  });

  class TestBackup extends CreateBackupCliCommand {
    protected createHandler(): Handler<CreateBackupCommand, string> {
      return { handle } as Handler<CreateBackupCommand, string>;
    }
  }

  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const outcome = await new TestBackup(argv, config).run().then(
    () => undefined,
    (error: unknown) => error as Error,
  );
  const printed = log.mock.calls.map((c) => c.join(' ')).join('\n');
  return { handle, outcome, printed };
}

const valid = ['-t=postgresql', '-h=localhost', '-p=5432', '-U=admin', '-d=shop', '-e=local'];
const without = (flag: string) => valid.filter((a) => !a.startsWith(`${flag}=`));
const withFlag = (flag: string, value: string) => [...without(flag), `${flag}=${value}`];

describe('casker backup (CLI flags)', () => {
  describe('valid invocation', () => {
    it('passes every flag to the handler as a command', async () => {
      const { handle, outcome } = await runBackup([
        '-t=postgresql',
        '-h=db.local',
        '-p=6543',
        '-U=admin',
        '-P=pass',
        '-d=shop',
        '-e=docker',
        '-c=pg-container',
        '-o=./my-dumps',
      ]);

      expect(outcome).toBeUndefined();
      expect(handle).toHaveBeenCalledWith({
        connection: {
          type: 'postgresql',
          host: 'db.local',
          port: 6543,
          username: 'admin',
          password: 'pass',
          database: 'shop',
        },
        execution: { mode: 'docker', container: 'pg-container' },
        outputDir: './my-dumps',
      });
    });

    it('also understands the long flag names', async () => {
      const { handle, outcome } = await runBackup([
        '--type=postgresql',
        '--host=localhost',
        '--port=5432',
        '--username=admin',
        '--password=pass',
        '--database=shop',
        '--execution=local',
        '--outputDir=/tmp/x',
      ]);

      expect(outcome).toBeUndefined();
      expect(handle.mock.calls[0]?.[0].outputDir).toBe('/tmp/x');
    });

    it('prints the backup id on success', async () => {
      const { printed } = await runBackup(valid, 'abc-123');

      expect(printed).toContain('Backup created successfully! Backup ID: abc-123');
    });

    it('defaults the output directory to ./backups', async () => {
      const { handle } = await runBackup(valid);

      expect(handle.mock.calls[0]?.[0].outputDir).toBe('./backups');
    });

    it('does not require a password', async () => {
      const { handle, outcome } = await runBackup(valid);

      expect(outcome).toBeUndefined();
      expect(handle.mock.calls[0]?.[0].connection.password).toBeUndefined();
    });

    it('runs locally without a container', async () => {
      const { handle, outcome } = await runBackup(valid);

      expect(outcome).toBeUndefined();
      expect(handle.mock.calls[0]?.[0].execution.mode).toBe('local');
    });
  });

  describe('required flags', () => {
    it.each(['-t', '-h', '-p', '-U', '-d', '-e'])(
      'rejects a call without %s and runs nothing',
      async (flag) => {
        const { handle, outcome, printed } = await runBackup(without(flag));

        expect(outcome).toBeInstanceOf(Error);
        expect(handle).not.toHaveBeenCalled();
        expect(printed).not.toContain('Backup created');
      },
    );
  });

  describe('docker execution', () => {
    // KNOWN DEFECT (audit A-04): the `container` constraint never requires the flag. Remove `.fails` once fixed.
    it.fails('rejects -e docker without -c (acceptance criterion)', async () => {
      const { handle, outcome } = await runBackup(withFlag('-e', 'docker'));

      expect(outcome).toBeInstanceOf(Error);
      expect(handle).not.toHaveBeenCalled();
    });

    it('accepts -e docker together with -c', async () => {
      const { handle, outcome } = await runBackup([...withFlag('-e', 'docker'), '-c=pg']);

      expect(outcome).toBeUndefined();
      expect(handle.mock.calls[0]?.[0].execution).toEqual({ mode: 'docker', container: 'pg' });
    });
  });

  describe('port', () => {
    it.each(['1', '65535'])('accepts the boundary port %s', async (port) => {
      const { handle, outcome } = await runBackup(withFlag('-p', port));

      expect(outcome).toBeUndefined();
      expect(handle.mock.calls[0]?.[0].connection.port).toBe(Number(port));
    });

    // KNOWN DEFECT (audit A-03): port range is not validated (DatabaseConnectionConfig is unused). Remove `.fails` once fixed.
    it.fails.each(['0', '65536', '-1', '99999'])(
      'rejects port %s and runs nothing',
      async (port) => {
        const { handle, outcome } = await runBackup(withFlag('-p', port));

        expect(outcome).toBeInstanceOf(Error);
        expect(handle).not.toHaveBeenCalled();
      },
    );

    it.each(['abc', '54.32', '5432abc', ''])('rejects non-integer port %j', async (port) => {
      const { handle, outcome } = await runBackup(withFlag('-p', port));

      expect(outcome).toBeInstanceOf(Error);
      expect(handle).not.toHaveBeenCalled();
    });
  });

  describe('empty and blank values', () => {
    // KNOWN DEFECT (audit A-03): blank host is not validated. Remove `.fails` once fixed.
    it.fails.each(['', ' ', '   '])('rejects host %j and runs nothing', async (host) => {
      const { handle, outcome } = await runBackup(withFlag('-h', host));

      expect(outcome).toBeInstanceOf(Error);
      expect(handle).not.toHaveBeenCalled();
    });

    // KNOWN DEFECT (audit A-03): blank database name is not validated. Remove `.fails` once fixed.
    it.fails.each(['', ' ', '   '])(
      'rejects database name %j and runs nothing',
      async (database) => {
        const { handle, outcome } = await runBackup(withFlag('-d', database));

        expect(outcome).toBeInstanceOf(Error);
        expect(handle).not.toHaveBeenCalled();
      },
    );
  });

  describe('flag values outside the supported set', () => {
    // KNOWN DEFECT (audit A-05): flag values are not restricted to the supported set. Remove `.fails` once fixed.
    it.fails('rejects an unknown execution target and runs nothing', async () => {
      const { handle, outcome } = await runBackup(withFlag('-e', 'kubernetes'));

      expect(outcome).toBeInstanceOf(Error);
      expect(handle).not.toHaveBeenCalled();
    });

    // KNOWN DEFECT (audit A-05): flag values are not restricted to the supported set. Remove `.fails` once fixed.
    it.fails('rejects an unknown database type and runs nothing', async () => {
      const { handle, outcome } = await runBackup(withFlag('-t', 'oracle'));

      expect(outcome).toBeInstanceOf(Error);
      expect(handle).not.toHaveBeenCalled();
    });
  });

  describe('handler failure', () => {
    it('exits with the error and does not print the success message', async () => {
      const { outcome, printed } = await runBackup(valid, new Error('Backup failed: boom'));

      expect(outcome?.message).toBe('Backup failed: boom');
      expect(printed).not.toContain('Backup created successfully');
    });
  });
});
