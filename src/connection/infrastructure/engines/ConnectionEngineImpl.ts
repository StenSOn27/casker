import type { DatabaseConnectionProps } from '../../../shared/domain/value-objects/ConnectionConfig.js';
import type { Logger } from '../../../shared/domain/interfaces/Logger.js';
import { errorMessage } from '../../../shared/utils/ErrorMessage.js';
import { ConnectionEngine } from '../../domain/interfaces/ConnectionEngine.js';
import { ConnectionFailedError } from '../../domain/errors/ConnectionFailedError.js';

export class ConnectionEngineImpl<T extends DatabaseConnectionProps> extends ConnectionEngine<T> {
  private logger: Logger;

  constructor(
    executor: ConnectionEngine<T>['executor'],
    builder: ConnectionEngine<T>['builder'],
    logger: Logger,
  ) {
    super(executor, builder);
    this.logger = logger;
  }

  async connection(config: T): Promise<void> {
    this.logger.log('probe started');

    try {
      await this.executor.execute(this.builder.buildConnectionCommandSpec(config));
    } catch (err) {
      this.logger.log('probe failed');
      throw new ConnectionFailedError(errorMessage(err));
    }

    this.logger.log('probe finished');
  }
}
