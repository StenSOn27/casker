import type {
  BackupListItem,
  ListBackupQuery,
} from '../../../backup/application/queries/ListBackupQuery.js';
import { ListBackupQueryHandler } from '../../../backup/application/queries/ListBackupQueryHandler.js';
import { BackupResultRepositoryImpl } from '../../../backup/infrastructure/persistance/repositories/BackupResultRepositoryImpl.js';
import type { QueryHandler } from '../../../shared/application/handlers/QueryHandler.js';
import { LoggerImpl } from '../../../shared/infrastructure/logger/LoggerImpl.js';
import { dataSource } from '../../hooks/init/ApplicationInitialize.js';

export function composeListBackupHandler(): QueryHandler<ListBackupQuery, BackupListItem[]> {
  const logger = new LoggerImpl();
  const repository = new BackupResultRepositoryImpl(dataSource.getDatabase(), logger);

  return new ListBackupQueryHandler(repository);
}
