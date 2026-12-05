import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BackupResult, Status } from '../../src/backup/domain/entities/BackupResult.js';
import { BackupResultRepository } from '../../src/backup/domain/repositories/BackupResultRepository.js';
import type { BackupCommandBuilder } from '../../src/backup/domain/interfaces/BackupCommandBuilder.js';
import type { CommandSpec } from '../../src/shared/domain/interfaces/CommandExecutor.js';
import type {
  DriverType,
  PostgresConnectionProps,
} from '../../src/shared/domain/value-objects/ConnectionConfig.js';

export function pgConnection(
  overrides: Partial<PostgresConnectionProps> = {},
): PostgresConnectionProps {
  return {
    type: 'postgresql',
    host: 'localhost',
    port: 5432,
    database: 'shop',
    username: 'admin',
    password: undefined,
    ...overrides,
  };
}

export async function makeTempDir(prefix = 'casker-test-'): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

export async function removeDir(dir: string): Promise<void> {
  // never fail a test on cleanup
  await rm(dir, { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined);
}

/** Repository that keeps results in memory, for unit tests. */
export class InMemoryBackupRepository extends BackupResultRepository {
  readonly saved: BackupResult[] = [];
  failWith: Error | undefined;

  async create(result: BackupResult): Promise<string> {
    if (this.failWith) throw this.failWith;
    this.saved.push(result);
    return result.getId();
  }

  async getAll(): Promise<BackupResult[]> {
    return [...this.saved];
  }

  async find(limit: number, status?: Status, driver?: DriverType): Promise<BackupResult[]> {
    return this.saved
      .filter((r) => (status ? r.getStatus() === status : true))
      .filter((r) => (driver ? r.getDriverType() === driver : true))
      .slice(0, limit);
  }
}

/**
 * Builder that runs `node -e <script>` instead of pg_dump, so the whole backup
 * pipeline (executor, stdout redirect, file handling) is tested without a database.
 */
export class NodeScriptBackupBuilder implements BackupCommandBuilder<PostgresConnectionProps> {
  constructor(
    private readonly script: string,
    private readonly bin: string = process.execPath,
  ) {}

  buildBackupCommandSpec(_config: PostgresConnectionProps, filePath: string): CommandSpec {
    return { bin: this.bin, args: ['-e', this.script], env: {}, stdoutFile: filePath };
  }
}
