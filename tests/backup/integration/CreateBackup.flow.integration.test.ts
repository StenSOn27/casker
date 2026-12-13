import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateBackupCommandHandler } from '../../../src/backup/application/commands/CreateBackupCommandHandler.js';
import type { CreateBackupCommand } from '../../../src/backup/application/commands/CreateBackupCommand.js';
import { ListBackupQueryHandler } from '../../../src/backup/application/queries/ListBackupQueryHandler.js';
import { BackupFailedError } from '../../../src/backup/domain/errors/BackupFailedError.js';
import { BackupEngineFactory } from '../../../src/backup/domain/factories/BackupEngineFactory.js';
import type { BackupEngine } from '../../../src/backup/domain/interfaces/BackupEngine.js';
import { BackupEngineImpl } from '../../../src/backup/infrastructure/engines/BackupEngineImpl.js';
import { BackupResultRepositoryImpl } from '../../../src/backup/infrastructure/persistance/repositories/BackupResultRepositoryImpl.js';
import { CommandExecutorFactoryImpl } from '../../../src/shared/infrastructure/factories/CommandExecutorFactoryImpl.js';
import { DataSource } from '../../../src/shared/infrastructure/persistance/config/data-source.js';
import type { CommandExecutor } from '../../../src/shared/domain/interfaces/CommandExecutor.js';
import {
  NodeScriptBackupBuilder,
  makeTempDir,
  pgConnection,
  removeDir,
} from '../../support/fixtures.js';
import { MIGRATIONS_DIR } from '../../../src/bootstrap/hooks/init/ApplicationInitialize.js';

/** Real engine, but running `node -e <script>` instead of pg_dump. */
class ScriptEngineFactory extends BackupEngineFactory {
  constructor(private readonly script: string) {
    super();
  }
  async create(_type: string, executor: CommandExecutor): Promise<BackupEngine> {
    return new BackupEngineImpl(executor, new NodeScriptBackupBuilder(this.script), {
      log: () => {},
    });
  }
}

describe('create backup: handler + engine + real history (sqlite)', () => {
  let dir: string;
  let dataDir: string;
  let repository: BackupResultRepositoryImpl;
  let dataSource: DataSource;
  const previousDataDir = process.env['CASKER_DATA_DIR'];

  beforeEach(async () => {
    dir = await makeTempDir('casker-backups-');
    dataDir = await makeTempDir('casker-data-');
    process.env['CASKER_DATA_DIR'] = dataDir;
    dataSource = new DataSource();
    dataSource.initialize();
    dataSource.runMigrations(MIGRATIONS_DIR);
    repository = new BackupResultRepositoryImpl(dataSource.getDatabase(), { log: () => {} });
  });

  afterEach(async () => {
    vi.useRealTimers();
    if (previousDataDir === undefined) delete process.env['CASKER_DATA_DIR'];
    else process.env['CASKER_DATA_DIR'] = previousDataDir;
    // release the sqlite file so the temp dir can be removed on Windows
    (dataSource.getDatabase() as unknown as { $client: DatabaseSync }).$client.close();
    await removeDir(dir);
    await removeDir(dataDir);
  });

  const handlerFor = (script: string) =>
    new CreateBackupCommandHandler(
      repository,
      new ScriptEngineFactory(script),
      new CommandExecutorFactoryImpl(),
      { log: () => {} },
    );

  const command = (overrides: Partial<CreateBackupCommand> = {}): CreateBackupCommand => ({
    connection: pgConnection(),
    execution: { mode: 'local' },
    outputDir: dir,
    ...overrides,
  });

  it('a successful run adds one success record with the correct size and database name', async () => {
    const id = await handlerFor(`process.stdout.write('0123456789')`).handle(
      command({ connection: pgConnection({ database: 'orders' }) }),
    );

    const history = await repository.getAll();
    expect(history).toHaveLength(1);
    expect(history[0]?.getId()).toBe(id);
    expect(history[0]?.getStatus()).toBe('success');
    expect(history[0]?.getSizeBytes()).toBe(10);
    expect(history[0]?.getName()).toBe('orders');
    expect(history[0]?.getDriverType()).toBe('postgresql');
    expect(history[0]?.getErrorMessage()).toBeUndefined();
  });

  it('the recorded file path points to the created backup file', async () => {
    await handlerFor(`process.stdout.write('data')`).handle(command());

    const [entry] = await repository.getAll();
    expect(existsSync(entry!.getFilePath())).toBe(true);
    expect(await readFile(entry!.getFilePath(), 'utf8')).toBe('data');
  });

  it('a failing run leaves no partial file and adds one failed record with a message', async () => {
    const script = `process.stdout.write('partial'); process.exit(2)`;

    await expect(handlerFor(script).handle(command())).rejects.toBeInstanceOf(BackupFailedError);

    expect(await readdir(dir)).toEqual([]);
    const history = await repository.getAll();
    expect(history).toHaveLength(1);
    expect(history[0]?.getStatus()).toBe('failed');
    expect(history[0]?.getSizeBytes()).toBe(0);
    expect(history[0]?.getName()).toBe('shop');
    expect(history[0]?.getErrorMessage()).toMatch(/exited with code 2/);
    expect(history[0]?.getFilePath()).toContain(dir);
  });

  // KNOWN DEFECT (audit A-02): the catch block deletes the pre-existing file. Remove `.fails` once fixed.
  it.fails(
    'a failed attempt is recorded, the existing backup with the same name stays intact',
    async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-24T12:00:00.000Z'));
      const existing = join(dir, 'postgresql-shop-2026-11-24T12-00-00-000Z.dump');
      await mkdir(dir, { recursive: true });
      await writeFile(existing, 'OLD');

      await expect(handlerFor(`process.stdout.write('NEW')`).handle(command())).rejects.toThrow();

      expect(await readFile(existing, 'utf8')).toBe('OLD');
      const history = await repository.getAll();
      expect(history).toHaveLength(1);
      expect(history[0]?.getStatus()).toBe('failed');
    },
  );

  it('every attempt, successful or failed, shows up in the history list', async () => {
    await handlerFor(`process.stdout.write('ok')`).handle(command());
    await handlerFor('process.exit(1)')
      .handle(command())
      .catch(() => undefined);

    const items = await new ListBackupQueryHandler(repository).handle({ limit: 10 });

    expect(items.map((i) => i.status).sort()).toEqual(['failed', 'success']);
    expect(items.find((i) => i.status === 'failed')?.errorMessage).toBeTruthy();
  });
});
