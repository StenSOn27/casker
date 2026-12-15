import type { CommandHandler } from '../../../shared/application/handlers/CommandHandler.js';
import type { CommandExecutorFactory } from '../../../shared/domain/factories/CommandExecutorFactory.js';
import type { Logger } from '../../../shared/domain/interfaces/Logger.js';
import { errorMessage } from '../../../shared/utils/ErrorMessage.js';
import type { RestoreEngineFactory } from '../../domain/factories/RestoreEngineFactory.js';
import type { RestoreCommand } from './RestoreCommand.js';

export class RestoreCommandHandler implements CommandHandler<RestoreCommand, void> {
  private engineFactory: RestoreEngineFactory;
  private executorFactory: CommandExecutorFactory;
  private logger: Logger;

  constructor(
    engineFactory: RestoreEngineFactory,
    executorFactory: CommandExecutorFactory,
    logger: Logger,
  ) {
    this.engineFactory = engineFactory;
    this.executorFactory = executorFactory;
    this.logger = logger;
  }

  async handle(command: RestoreCommand): Promise<void> {
    this.logger.log(
      `restore started db=${command.connection.database} file=${command.backupFilePath}`,
    );

    try {
      const executor = await this.executorFactory.create(command.execution);
      const restoreEngine = await this.engineFactory.create(command.connection.type, executor);
      await restoreEngine.restore(command.connection, command.backupFilePath);
    } catch (err) {
      this.logger.log(`restore finished status=failed reason=${errorMessage(err)}`);
      throw err;
    }

    this.logger.log('restore finished status=success');
  }
}
