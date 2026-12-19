import { and, desc, eq } from 'drizzle-orm';
import type { DriverType } from '../../../../shared/domain/value-objects/ConnectionConfig.js';
import type { Database } from '../../../../shared/infrastructure/persistance/config/data-source.js';
import type { BackupResult, Status } from '../../../domain/entities/BackupResult.js';
import { BackupResultRepository } from '../../../domain/repositories/BackupResultRepository.js';
import { backupResultModel } from '../entities/BackupResultModel.js';
import { BackupResultMapper } from '../mappers/BackupResultMapper.js';
import type { Logger } from '../../../../shared/domain/interfaces/Logger.js';

export class BackupResultRepositoryImpl extends BackupResultRepository {
  constructor(
    private readonly db: Database,
    private readonly logger: Logger,
  ) {
    super();
  }

  async create(result: BackupResult): Promise<string> {
    const row = BackupResultMapper.toPersistence(result);
    try {
      await this.db.insert(backupResultModel).values(row);
    } catch (err) {
      this.logger.log(`history write failed id=${row.id}`);
      throw err;
    }
    this.logger.log(`history write ok id=${row.id}`);
    return row.id;
  }

  async getAll(status?: Status, driver?: DriverType): Promise<BackupResult[]> {
    const rows = await this.db
      .select()
      .from(backupResultModel)
      .where(
        and(
          status !== undefined ? eq(backupResultModel.status, status) : undefined,
          driver !== undefined ? eq(backupResultModel.driverType, driver) : undefined,
        ),
      )
      .orderBy(desc(backupResultModel.createdAt));
    return rows.map((row) => BackupResultMapper.toDomain(row));
  }

  async find(limit: number, status?: Status, driverType?: DriverType): Promise<BackupResult[]> {
    const rows = await this.db
      .select()
      .from(backupResultModel)
      .where(
        and(
          status !== undefined ? eq(backupResultModel.status, status) : undefined,
          driverType !== undefined ? eq(backupResultModel.driverType, driverType) : undefined,
        ),
      )
      .orderBy(desc(backupResultModel.createdAt))
      .limit(limit);

    return rows.map((row) => BackupResultMapper.toDomain(row));
  }
}
