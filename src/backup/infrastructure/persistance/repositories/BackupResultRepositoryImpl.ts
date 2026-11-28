import { and, desc, eq } from 'drizzle-orm';
import type { DriverType } from '../../../../shared/domain/value-objects/ConnectionConfig.js';
import type { Database } from '../../../../shared/infrastructure/persistance/config/data-source.js';
import type { BackupResult, Status } from '../../../domain/entities/BackupResult.js';
import { BackupResultRepository } from '../../../domain/repositories/BackupResultRepository.js';
import { backupResultModel } from '../entities/BackupResultModel.js';
import { BackupResultMapper } from '../mappers/BackupResultMapper.js';

export class BackupResultRepositoryImpl extends BackupResultRepository {
  constructor(private readonly db: Database) {
    super();
  }

  async create(result: BackupResult): Promise<string> {
    const row = BackupResultMapper.toPersistence(result);
    await this.db.insert(backupResultModel).values(row);
    return row.id;
  }

  async getAll(): Promise<BackupResult[]> {
    const rows = await this.db.select().from(backupResultModel);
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
