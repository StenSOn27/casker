import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateBackupCommandHandler } from '../../../src/backup/application/commands/CreateBackupCommandHandler.js';
import type { CreateBackupCommand } from '../../../src/backup/application/commands/CreateBackupCommand.js';
import { BackupResult } from '../../../src/backup/domain/entities/BackupResult.js';
import { BackupFailedError } from '../../../src/backup/domain/errors/BackupFailedError.js';
import { BackupEngineFactory } from '../../../src/backup/domain/factories/BackupEngineFactory.js';
import type { BackupEngine } from '../../../src/backup/domain/interfaces/BackupEngine.js';
import { UnsupportedDatabaseError } from '../../../src/shared/domain/errors/DatabaseErrors.js';
import type { CommandExecutorFactory } from '../../../src/shared/domain/factories/CommandExecutorFactory.js';
import type { CommandExecutor } from '../../../src/shared/domain/interfaces/CommandExecutor.js';
import { InMemoryBackupRepository, pgConnection } from '../../support/fixtures.js';

class FakeEngineFactory extends BackupEngineFactory {
  readonly backup = vi.fn<(config: unknown, outputDir: string) => Promise<BackupResult>>();
  createdWith: { type: string; executor: CommandExecutor } | undefined;
  failWith: Error | undefined;

  async create(type: string, executor: CommandExecutor): Promise<BackupEngine> {
    if (this.failWith) throw this.failWith;
    this.createdWith = { type, executor };
    return { backup: this.backup } as unknown as BackupEngine;
  }
}

function setup() {
  const repository = new InMemoryBackupRepository();
  const engineFactory = new FakeEngineFactory();
  const executor = { execute: vi.fn() } as unknown as CommandExecutor;
  const executorFactory: CommandExecutorFactory = { create: vi.fn(async () => executor) };
  const handler = new CreateBackupCommandHandler(repository, engineFactory, executorFactory, {
    log: () => {},
  });
  return { repository, engineFactory, executor, executorFactory, handler };
}

function command(overrides: Partial<CreateBackupCommand> = {}): CreateBackupCommand {
  return {
    connection: pgConnection(),
    execution: { mode: 'local' },
    outputDir: './backups',
    ...overrides,
  };
}

describe('CreateBackupCommandHandler', () => {
  let ctx: ReturnType<typeof setup>;

  beforeEach(() => {
    ctx = setup();
  });

  describe('successful backup', () => {
    it('records exactly one success entry and returns its id', async () => {
      const produced = BackupResult.succeeded('postgresql', '/b/x.dump', 42, 'shop');
      ctx.engineFactory.backup.mockResolvedValue(produced);

      const id = await ctx.handler.handle(command());

      expect(id).toBe(produced.getId());
      expect(ctx.repository.saved).toEqual([produced]);
      expect(ctx.repository.saved[0]?.getStatus()).toBe('success');
    });

    it('backs up with the requested connection and output directory', async () => {
      ctx.engineFactory.backup.mockResolvedValue(
        BackupResult.succeeded('postgresql', 'f', 1, 'shop'),
      );
      const connection = pgConnection({ database: 'orders' });

      await ctx.handler.handle(command({ connection, outputDir: '/data/dumps' }));

      expect(ctx.engineFactory.backup).toHaveBeenCalledWith(connection, '/data/dumps');
    });

    it('runs the tool through the executor chosen by the execution target', async () => {
      ctx.engineFactory.backup.mockResolvedValue(
        BackupResult.succeeded('postgresql', 'f', 1, 'shop'),
      );
      const execution = { mode: 'docker', container: 'pg' } as const;

      await ctx.handler.handle(command({ execution }));

      expect(ctx.executorFactory.create).toHaveBeenCalledWith(execution);
      expect(ctx.engineFactory.createdWith?.executor).toBe(ctx.executor);
    });

    it('picks the engine by the database type', async () => {
      ctx.engineFactory.backup.mockResolvedValue(
        BackupResult.succeeded('postgresql', 'f', 1, 'shop'),
      );

      await ctx.handler.handle(command());

      expect(ctx.engineFactory.createdWith?.type).toBe('postgresql');
    });

    it('records every run separately', async () => {
      ctx.engineFactory.backup.mockImplementation(async () =>
        BackupResult.succeeded('postgresql', 'f', 1, 'shop'),
      );

      const first = await ctx.handler.handle(command());
      const second = await ctx.handler.handle(command());

      expect(first).not.toBe(second);
      expect(ctx.repository.saved).toHaveLength(2);
    });
  });

  describe('dump failure (BackupFailedError)', () => {
    const failure = () => new BackupFailedError('pg_dump exited with code 1', '/b/x.dump');

    it('rethrows the same error', async () => {
      const error = failure();
      ctx.engineFactory.backup.mockRejectedValue(error);

      await expect(ctx.handler.handle(command())).rejects.toBe(error);
    });

    it('records one failed entry with size 0, the file path, database name and reason', async () => {
      ctx.engineFactory.backup.mockRejectedValue(failure());

      await ctx.handler
        .handle(command({ connection: pgConnection({ database: 'orders' }) }))
        .catch(() => undefined);

      expect(ctx.repository.saved).toHaveLength(1);
      const [entry] = ctx.repository.saved;
      expect(entry?.getStatus()).toBe('failed');
      expect(entry?.getSizeBytes()).toBe(0);
      expect(entry?.getFilePath()).toBe('/b/x.dump');
      expect(entry?.getName()).toBe('orders');
      expect(entry?.getDriverType()).toBe('postgresql');
      expect(entry?.getErrorMessage()).toBe('pg_dump exited with code 1');
    });

    it('does not record a success entry', async () => {
      ctx.engineFactory.backup.mockRejectedValue(failure());

      await ctx.handler.handle(command()).catch(() => undefined);

      expect(ctx.repository.saved.filter((r) => r.getStatus() === 'success')).toHaveLength(0);
    });

    it('still fails when the failure itself cannot be recorded', async () => {
      ctx.engineFactory.backup.mockRejectedValue(failure());
      ctx.repository.failWith = new Error('disk full');

      await expect(ctx.handler.handle(command())).rejects.toThrow();
    });
  });

  describe('other errors', () => {
    it('propagates an unexpected engine error', async () => {
      ctx.engineFactory.backup.mockRejectedValue(new Error('stat failed'));

      await expect(ctx.handler.handle(command())).rejects.toThrow('stat failed');
    });

    it('does not record an unexpected engine error as a failed backup', async () => {
      ctx.engineFactory.backup.mockRejectedValue(new Error('stat failed'));

      await ctx.handler.handle(command()).catch(() => undefined);

      expect(ctx.repository.saved).toEqual([]);
    });

    it('fails for an unsupported database type', async () => {
      ctx.engineFactory.failWith = new UnsupportedDatabaseError('mysql');

      await expect(ctx.handler.handle(command())).rejects.toThrow(
        'Unsupported database type: mysql',
      );
    });

    it('propagates a history write error after a successful dump', async () => {
      ctx.engineFactory.backup.mockResolvedValue(
        BackupResult.succeeded('postgresql', 'f', 1, 'shop'),
      );
      ctx.repository.failWith = new Error('disk full');

      await expect(ctx.handler.handle(command())).rejects.toThrow('disk full');
    });

    it('propagates an executor creation error and records nothing', async () => {
      ctx.executorFactory.create = vi.fn(async () => {
        throw new Error('no such executor');
      });

      await expect(ctx.handler.handle(command())).rejects.toThrow('no such executor');
      expect(ctx.repository.saved).toHaveLength(0);
    });
  });
});
