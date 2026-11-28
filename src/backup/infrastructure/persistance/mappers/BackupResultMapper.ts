import type { DriverType } from '../../../../shared/domain/value-objects/ConnectionConfig.js';
import { BackupResult } from '../../../domain/entities/BackupResult.js';
import type { Status } from '../../../domain/entities/BackupResult.js';
import type { BackupResultRow } from '../entities/BackupResultModel.js';

export class BackupResultMapper {
  static toDomain(row: BackupResultRow): BackupResult {
    return BackupResult.reconstitute(
      row.id,
      row.driverType as DriverType,
      row.filePath,
      row.sizeBytes,
      row.status as Status,
      row.name,
      new Date(row.createdAt),
      row.errorMessage ?? undefined,
    );
  }

  static toPersistence(entity: BackupResult): BackupResultRow {
    return {
      id: entity.getId(),
      driverType: entity.getDriverType(),
      filePath: entity.getFilePath(),
      sizeBytes: entity.getSizeBytes(),
      status: entity.getStatus(),
      name: entity.getName(),
      errorMessage: entity.getErrorMessage() ?? null,
      createdAt: entity.getCreatedAt().toISOString(),
    };
  }
}
