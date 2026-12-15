import { Config } from '@oclif/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RestoreCommand } from '../../../src/restore/application/commands/RestoreCommand.js';
import RestoreCliCommand from '../../../src/restore/presentation/cli/RestoreCliCommand.js';
import type { Handler } from '../../../src/shared/application/handlers/Handler.js';

let config: Config;

beforeAll(async () => {
  config = await Config.load(process.cwd());
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Runs the real oclif command with a fake handler; returns what the handler got. */
async function run(argv: string[]) {
  const handle = vi.fn(async (input: RestoreCommand) => {
    void input;
  });

  class TestCommand extends RestoreCliCommand {
    protected createHandler(): Handler<RestoreCommand, void> {
      return { handle } as Handler<RestoreCommand, void>;
    }
  }

  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const outcome = await new TestCommand(argv, config).run().then(
    () => undefined,
    (error: unknown) => error as Error,
  );
  return { handle, outcome };
}

const valid = [
  '-t=postgresql',
  '-h=localhost',
  '-p=5432',
  '-U=admin',
  '-d=shop',
  '-e=local',
  '-f=./dump.backup',
];
const withFlag = (flag: string, value: string) => [
  ...valid.filter((a) => !a.startsWith(`${flag}=`)),
  `${flag}=${value}`,
];

describe('casker restore (CLI flags)', () => {
  describe('docker execution', () => {
    it('rejects -e docker without -c', async () => {
      const { handle, outcome } = await run(withFlag('-e', 'docker'));

      expect(outcome).toBeInstanceOf(Error);
      expect(outcome?.message).toContain('--container');
      expect(handle).not.toHaveBeenCalled();
    });

    it('accepts -e docker together with -c', async () => {
      const { handle, outcome } = await run([...withFlag('-e', 'docker'), '-c=pg']);

      expect(outcome).toBeUndefined();
      expect(handle.mock.calls[0]?.[0].execution).toEqual({ mode: 'docker', container: 'pg' });
    });

    it('runs locally without a container', async () => {
      const { handle, outcome } = await run(valid);

      expect(outcome).toBeUndefined();
      expect(handle).toHaveBeenCalledOnce();
    });
  });
});
