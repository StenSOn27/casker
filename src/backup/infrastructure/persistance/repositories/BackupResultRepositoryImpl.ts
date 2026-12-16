import type { BackupHistory } from '@casker/backup-history';
import type { DriverType } from '../../../../shared/domain/value-objects/ConnectionConfig.js';
import type { BackupResult, Status } from '../../../domain/entities/BackupResult.js';
import { BackupResultRepository } from '../../../domain/repositories/BackupResultRepository.js';
import { BackupResultMapper } from '../mappers/BackupResultMapper.js';

/**
 * Adapter from the domain port to the @casker/backup-history package. Storage,
 * schema and migrations live in the package; this class only maps types.
 */
export class BackupResultRepositoryImpl extends BackupResultRepository {
  constructor(private readonly history: BackupHistory) {
    super();
  }

  async create(result: BackupResult): Promise<string> {
    return this.history.add(BackupResultMapper.toRecord(result));
  }

  async getAll(status?: Status, driver?: DriverType): Promise<BackupResult[]> {
    const records = await this.history.list({ status, driverType: driver });
    return records.map((r) => BackupResultMapper.toDomain(r));
  }

  async find(limit: number, status?: Status, driver?: DriverType): Promise<BackupResult[]> {
    const records = await this.history.list({ limit, status, driverType: driver });
    return records.map((r) => BackupResultMapper.toDomain(r));
  }
}
