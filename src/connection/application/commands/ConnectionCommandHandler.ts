import type { CommandHandler } from '../../../shared/application/handlers/CommandHandler.js';
import type { CommandExecutorFactory } from '../../../shared/domain/factories/CommandExecutorFactory.js';
import type { Logger } from '../../../shared/domain/interfaces/Logger.js';
import { errorMessage } from '../../../shared/utils/ErrorMessage.js';
import type { ConnectionEngineFactory } from '../../domain/factories/ConnectionEngineFactory.js';
import type { ConnectionCommand } from './ConnectionCommand.js';

export class ConnectionCommandHandler implements CommandHandler<ConnectionCommand, void> {
  private engineFactory: ConnectionEngineFactory;
  private executorFactory: CommandExecutorFactory;
  private logger: Logger;

  constructor(
    engineFactory: ConnectionEngineFactory,
    executorFactory: CommandExecutorFactory,
    logger: Logger,
  ) {
    this.engineFactory = engineFactory;
    this.executorFactory = executorFactory;
    this.logger = logger;
  }

  async handle(command: ConnectionCommand): Promise<void> {
    this.logger.log(
      `connection check started host=${command.connection.host} port=${command.connection.port}`,
    );

    try {
      const executor = await this.executorFactory.create(command.execution);
      const connectionEngine = await this.engineFactory.create(command.connection.type, executor);
      await connectionEngine.connection(command.connection);
    } catch (err) {
      this.logger.log(`connection check finished status=failed reason=${errorMessage(err)}`);
      throw err;
    }

    this.logger.log('connection check finished status=ok');
  }
}
