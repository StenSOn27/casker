import type { BackupEngine } from '../../domain/interfaces/BackupEngine.js';
import type { CommandExecutor } from '../../../shared/domain/interfaces/CommandExecutor.js';
import { BackupEngineFactory } from '../../domain/factories/BackupEngineFactory.js';
import { PostgresBackupCommandBuilder } from '../builders/PostgresBackupCommandBuilder.js';
import type { BackupCommandBuilder } from '../../domain/interfaces/BackupCommandBuilder.js';
import type {
  DatabaseConnectionProps,
  DriverType,
} from '../../../shared/domain/value-objects/ConnectionConfig.js';
import { BackupEngineImpl } from '../engines/BackupEngineImpl.js';
import { UnsupportedDatabaseError } from '../../../shared/domain/errors/DatabaseErrors.js';
import type { Logger } from '../../../shared/domain/interfaces/Logger.js';

// @ts-expect-error TS2741: mysql engine is not implemented yet
const builders: Record<DriverType, BackupCommandBuilder<DatabaseConnectionProps>> = {
  postgresql: new PostgresBackupCommandBuilder(),
  // mysql: new MySqlBackupCommandBuilder(),
};

export class BackupEngineFactoryImpl extends BackupEngineFactory {
  private logger: Logger;

  constructor(logger: Logger) {
    super();
    this.logger = logger;
  }

  async create(type: DriverType, executor: CommandExecutor): Promise<BackupEngine> {
    const builder = builders[type];
    if (!builder) throw new UnsupportedDatabaseError(type);
    return new BackupEngineImpl(executor, builder, this.logger);
  }
}
