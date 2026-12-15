import { describe, expect, it, vi } from 'vitest';
import { ConnectionCommandHandler } from '../../../src/connection/application/commands/ConnectionCommandHandler.js';
import type { ConnectionCommand } from '../../../src/connection/application/commands/ConnectionCommand.js';
import { ConnectionFailedError } from '../../../src/connection/domain/errors/ConnectionFailedError.js';
import type { ConnectionEngine } from '../../../src/connection/domain/interfaces/ConnectionEngine.js';
import type { ConnectionEngineFactory } from '../../../src/connection/domain/factories/ConnectionEngineFactory.js';
import type { CommandExecutorFactory } from '../../../src/shared/domain/factories/CommandExecutorFactory.js';
import type { CommandExecutor } from '../../../src/shared/domain/interfaces/CommandExecutor.js';
import { pgConnection } from '../../support/fixtures.js';

function setup() {
  const connection = vi.fn<(config: unknown) => Promise<void>>();
  const executor = { execute: vi.fn() } as unknown as CommandExecutor;
  const engineFactory = {
    create: vi.fn(async () => ({ connection }) as unknown as ConnectionEngine),
  } as unknown as ConnectionEngineFactory;
  const executorFactory: CommandExecutorFactory = { create: vi.fn(async () => executor) };
  const logs: string[] = [];
  const handler = new ConnectionCommandHandler(engineFactory, executorFactory, {
    log: (m) => logs.push(m),
  });
  return { connection, engineFactory, executorFactory, executor, logs, handler };
}

const command: ConnectionCommand = {
  connection: pgConnection(),
  execution: { mode: 'local' },
};

describe('ConnectionCommandHandler', () => {
  it('probes the database through the engine for its type', async () => {
    const ctx = setup();

    await ctx.handler.handle(command);

    expect(ctx.executorFactory.create).toHaveBeenCalledWith({ mode: 'local' });
    expect(ctx.engineFactory.create).toHaveBeenCalledWith('postgresql', ctx.executor);
    expect(ctx.connection).toHaveBeenCalledWith(command.connection);
  });

  it('logs the start and a successful finish', async () => {
    const ctx = setup();

    await ctx.handler.handle(command);

    expect(ctx.logs).toEqual([
      'connection check started host=localhost port=5432',
      'connection check finished status=ok',
    ]);
  });

  it('logs the reason and rethrows when the probe fails', async () => {
    const ctx = setup();
    const error = new ConnectionFailedError('pg_isready exited with code 2');
    ctx.connection.mockRejectedValue(error);

    await expect(ctx.handler.handle(command)).rejects.toBe(error);

    expect(ctx.logs).toEqual([
      'connection check started host=localhost port=5432',
      'connection check finished status=failed reason=Connection failed: pg_isready exited with code 2',
    ]);
  });
});
