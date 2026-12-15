import { ConnectionEngineFactoryImpl } from '../../../connection/infrastructure/factories/ConnectionEngineFactoryImpl.js';
import { ConnectionCommandHandler } from '../../../connection/application/commands/ConnectionCommandHandler.js';
import type { CommandHandler } from '../../../shared/application/handlers/CommandHandler.js';
import type { CommandExecutorFactory } from '../../../shared/domain/factories/CommandExecutorFactory.js';
import type { ConnectionCommand } from '../../../connection/application/commands/ConnectionCommand.js';
import { LoggerImpl } from '../../../shared/infrastructure/logger/LoggerImpl.js';

export function composeConnectionHandler(
  executorFactory: CommandExecutorFactory,
): CommandHandler<ConnectionCommand, void> {
  const logger = new LoggerImpl();
  const engineFactory = new ConnectionEngineFactoryImpl(logger);

  return new ConnectionCommandHandler(engineFactory, executorFactory, logger);
}
