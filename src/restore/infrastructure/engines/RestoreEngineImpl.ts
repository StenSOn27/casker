import type { DatabaseConnectionProps } from '../../../shared/domain/value-objects/ConnectionConfig.js';
import type { Logger } from '../../../shared/domain/interfaces/Logger.js';
import { errorMessage } from '../../../shared/utils/ErrorMessage.js';
import { RestoreEngine } from '../../domain/interfaces/RestoreEngine.js';
import { RestoreFailedError } from '../../domain/errors/RestoreFailedError.js';

export class RestoreEngineImpl<T extends DatabaseConnectionProps> extends RestoreEngine<T> {
  private logger: Logger;

  constructor(
    executor: RestoreEngine<T>['executor'],
    builder: RestoreEngine<T>['builder'],
    logger: Logger,
  ) {
    super(executor, builder);
    this.logger = logger;
  }

  async restore(config: T, backupFilePath: string): Promise<void> {
    this.logger.log(`load started file=${backupFilePath}`);

    try {
      await this.executor.execute(this.builder.buildRestoreCommandSpec(config, backupFilePath));
    } catch (err) {
      this.logger.log('load failed');
      throw new RestoreFailedError(errorMessage(err));
    }

    this.logger.log('load finished');
  }
}
