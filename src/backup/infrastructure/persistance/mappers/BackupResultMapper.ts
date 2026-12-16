import type { BackupRecord } from '@casker/backup-history';
import type { DriverType } from '../../../../shared/domain/value-objects/ConnectionConfig.js';
import { BackupResult } from '../../../domain/entities/BackupResult.js';

/** Maps the domain entity to the backup-history package's record and back. */
export class BackupResultMapper {
  static toDomain(record: BackupRecord): BackupResult {
    return BackupResult.reconstitute(
      record.id,
      record.driverType as DriverType,
      record.filePath,
      record.sizeBytes,
      record.status,
      record.name,
      record.createdAt,
      record.errorMessage,
    );
  }

  static toRecord(entity: BackupResult): BackupRecord {
    return {
      id: entity.getId(),
      driverType: entity.getDriverType(),
      filePath: entity.getFilePath(),
      sizeBytes: entity.getSizeBytes(),
      status: entity.getStatus(),
      name: entity.getName(),
      createdAt: entity.getCreatedAt(),
      errorMessage: entity.getErrorMessage(),
    };
  }
}
