import { Config } from '@oclif/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ConnectionCommand } from '../../../src/connection/application/commands/ConnectionCommand.js';
import ConnectionCliCommand from '../../../src/connection/presentation/cli/ConnectionCliCommand.js';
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
  const handle = vi.fn(async (input: ConnectionCommand) => {
    void input;
  });

  class TestCommand extends ConnectionCliCommand {
    protected createHandler(): Handler<ConnectionCommand, void> {
      return { handle } as Handler<ConnectionCommand, void>;
    }
  }

  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const outcome = await new TestCommand(argv, config).run().then(
    () => undefined,
    (error: unknown) => error as Error,
  );
  return { handle, outcome };
}

const valid = ['-t=postgresql', '-h=localhost', '-p=5432', '-U=admin', '-d=shop', '-e=local'];
const withFlag = (flag: string, value: string) => [
  ...valid.filter((a) => !a.startsWith(`${flag}=`)),
  `${flag}=${value}`,
];

describe('casker connection (CLI flags)', () => {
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
