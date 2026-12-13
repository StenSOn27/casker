import type { DriverType } from '../../../shared/domain/value-objects/ConnectionConfig.js';
import type { BackupResult, Status } from '../entities/BackupResult.js';

export abstract class BackupResultRepository {
  abstract create(result: BackupResult): Promise<string>;
  abstract getAll(status?: Status, driver?: DriverType): Promise<BackupResult[]>;
  abstract find(limit: number, status?: Status, driver?: DriverType): Promise<BackupResult[]>;
}
