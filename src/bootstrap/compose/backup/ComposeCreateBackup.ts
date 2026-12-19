import { CreateBackupCommandHandler } from '../../../backup/application/commands/CreateBackupCommandHandler.js';
import { BackupEngineFactoryImpl } from '../../../backup/infrastructure/factories/BackupEngineFactoryImpl.js';
import { BackupResultRepositoryImpl } from '../../../backup/infrastructure/persistance/repositories/BackupResultRepositoryImpl.js';
import type { CommandHandler } from '../../../shared/application/handlers/CommandHandler.js';
import type { CommandExecutorFactory } from '../../../shared/domain/factories/CommandExecutorFactory.js';
import type { CreateBackupCommand } from '../../../backup/application/commands/CreateBackupCommand.js';
import { dataSource } from '../../hooks/init/ApplicationInitialize.js';
import { LoggerImpl } from '../../../shared/infrastructure/logger/LoggerImpl.js';

export function composeCreateBackupHandler(
  executorFactory: CommandExecutorFactory,
): CommandHandler<CreateBackupCommand, string> {
  const logger = new LoggerImpl();
  const repository = new BackupResultRepositoryImpl(dataSource.getDatabase(), logger);
  const engineFactory = new BackupEngineFactoryImpl(logger);

  return new CreateBackupCommandHandler(repository, engineFactory, executorFactory, logger);
}
