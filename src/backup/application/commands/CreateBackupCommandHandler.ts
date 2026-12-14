import { CommandHandler } from '../../../shared/application/handlers/CommandHandler.js';
import { BackupResultRepository } from '../../domain/repositories/BackupResultRepository.js';
import type { CommandExecutorFactory } from '../../../shared/domain/factories/CommandExecutorFactory.js';
import type { CreateBackupCommand } from './CreateBackupCommand.js';
import { BackupResult } from '../../domain/entities/BackupResult.js';
import { BackupFailedError } from '../../domain/errors/BackupFailedError.js';
import type { BackupEngineFactory } from '../../domain/factories/BackupEngineFactory.js';
import type { Logger } from '../../../shared/domain/interfaces/Logger.js';
import { HistoryWriteError } from '../../domain/errors/HistoryWriteError.js';
import { errorMessage } from '../../../shared/utils/ErrorMessage.js';

export class CreateBackupCommandHandler implements CommandHandler<CreateBackupCommand, string> {
  private repository: BackupResultRepository;
  private engineFactory: BackupEngineFactory;
  private executorFactory: CommandExecutorFactory;
  private logger: Logger;

  constructor(
    repository: BackupResultRepository,
    engineFactory: BackupEngineFactory,
    executorFactory: CommandExecutorFactory,
    logger: Logger,
  ) {
    this.repository = repository;
    this.engineFactory = engineFactory;
    this.executorFactory = executorFactory;
    this.logger = logger;
  }

  async handle(command: CreateBackupCommand): Promise<string> {
    this.logger.log(`backup started db=${command.connection.database}`);

    const executor = await this.executorFactory.create(command.execution);
    const backupEngine = await this.engineFactory.create(command.connection.type, executor);

    try {
      const backupResult = await backupEngine.backup(command.connection, command.outputDir);
      try {
        await this.repository.create(backupResult);
      } catch (err) {
        throw new HistoryWriteError(backupResult.getFilePath(), errorMessage(err));
      }
      this.logger.log(`backup saved status=success id=${backupResult.getId()}`);
      return backupResult.getId();
    } catch (err) {
      if (err instanceof BackupFailedError) {
        await this.repository.create(
          BackupResult.failed(
            command.connection.type,
            err.filePath,
            command.connection.database,
            err.reason,
          ),
        );
        this.logger.log(`backup saved status=failed reason=${err.reason}`);
      }
      throw err;
    }
  }
}
