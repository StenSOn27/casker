import { join } from 'node:path';
import * as fs from 'node:fs/promises';
import { BackupResult } from '../../domain/entities/BackupResult.js';
import type { DatabaseConnectionProps } from '../../../shared/domain/value-objects/ConnectionConfig.js';
import { errorMessage } from '../../../shared/utils/ErrorMessage.js';
import { BackupFailedError } from '../../domain/errors/BackupFailedError.js';
import { BackupEngine } from '../../domain/interfaces/BackupEngine.js';
import type { Logger } from '../../../shared/domain/interfaces/Logger.js';

export class BackupEngineImpl<T extends DatabaseConnectionProps> extends BackupEngine<T> {
  private logger: Logger;

  constructor(
    executor: BackupEngine<T>['executor'],
    builder: BackupEngine<T>['builder'],
    logger: Logger,
  ) {
    super(executor, builder);
    this.logger = logger;
  }

  async backup(config: T, outputDir: string): Promise<BackupResult> {
    const fileName = this.buildBackupFileName(config.type, config.database, new Date());
    const filePath = join(outputDir, fileName);

    this.logger.log(`dump started file=${filePath}`);

    try {
      const commandSpec = this.builder.buildBackupCommandSpec(config, filePath);
      await this.executor.execute(commandSpec);
    } catch (err) {
      // EEXIST means the file belongs to an earlier backup, not to this attempt
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') {
        await fs.rm(filePath, { force: true });
      }
      this.logger.log('dump failed');
      throw new BackupFailedError(errorMessage(err), filePath);
    }

    const stats = await fs.stat(filePath);
    this.logger.log(`dump finished size=${stats.size}`);
    return BackupResult.succeeded(config.type, filePath, stats.size, config.database);
  }
}
