import { describe, expect, it, vi } from 'vitest';
import { RestoreCommandHandler } from '../../../src/restore/application/commands/RestoreCommandHandler.js';
import type { RestoreCommand } from '../../../src/restore/application/commands/RestoreCommand.js';
import { RestoreFailedError } from '../../../src/restore/domain/errors/RestoreFailedError.js';
import type { RestoreEngine } from '../../../src/restore/domain/interfaces/RestoreEngine.js';
import type { RestoreEngineFactory } from '../../../src/restore/domain/factories/RestoreEngineFactory.js';
import type { CommandExecutorFactory } from '../../../src/shared/domain/factories/CommandExecutorFactory.js';
import type { CommandExecutor } from '../../../src/shared/domain/interfaces/CommandExecutor.js';
import { pgConnection } from '../../support/fixtures.js';

function setup() {
  const restore = vi.fn<(config: unknown, file: string) => Promise<void>>();
  const executor = { execute: vi.fn() } as unknown as CommandExecutor;
  const engineFactory = {
    create: vi.fn(async () => ({ restore }) as unknown as RestoreEngine),
  } as unknown as RestoreEngineFactory;
  const executorFactory: CommandExecutorFactory = { create: vi.fn(async () => executor) };
  const logs: string[] = [];
  const handler = new RestoreCommandHandler(engineFactory, executorFactory, {
    log: (m) => logs.push(m),
  });
  return { restore, engineFactory, executorFactory, executor, logs, handler };
}

const command: RestoreCommand = {
  connection: pgConnection(),
  execution: { mode: 'local' },
  backupFilePath: '/b/shop.dump',
};

describe('RestoreCommandHandler', () => {
  it('restores the file into the database through the engine for its type', async () => {
    const ctx = setup();

    await ctx.handler.handle(command);

    expect(ctx.executorFactory.create).toHaveBeenCalledWith({ mode: 'local' });
    expect(ctx.engineFactory.create).toHaveBeenCalledWith('postgresql', ctx.executor);
    expect(ctx.restore).toHaveBeenCalledWith(command.connection, '/b/shop.dump');
  });

  it('logs the start and a successful finish', async () => {
    const ctx = setup();

    await ctx.handler.handle(command);

    expect(ctx.logs).toEqual([
      'restore started db=shop file=/b/shop.dump',
      'restore finished status=success',
    ]);
  });

  it('logs the reason and rethrows when the restore fails', async () => {
    const ctx = setup();
    const error = new RestoreFailedError('pg_restore exited with code 1');
    ctx.restore.mockRejectedValue(error);

    await expect(ctx.handler.handle(command)).rejects.toBe(error);

    expect(ctx.logs).toEqual([
      'restore started db=shop file=/b/shop.dump',
      'restore finished status=failed reason=Restore failed: pg_restore exited with code 1',
    ]);
  });
});
