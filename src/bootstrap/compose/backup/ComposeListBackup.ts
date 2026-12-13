import type {
  BackupListItem,
  ListBackupQuery,
} from '../../../backup/application/queries/ListBackupQuery.js';
import { ListBackupQueryHandler } from '../../../backup/application/queries/ListBackupQueryHandler.js';
import { BackupResultRepositoryImpl } from '../../../backup/infrastructure/persistance/repositories/BackupResultRepositoryImpl.js';
import type { QueryHandler } from '../../../shared/application/handlers/QueryHandler.js';
import { dataSource } from '../../hooks/init/ApplicationInitialize.js';

export function composeListBackupHandler(): QueryHandler<ListBackupQuery, BackupListItem[]> {
  const repository = new BackupResultRepositoryImpl(dataSource.getDatabase());

  return new ListBackupQueryHandler(repository);
}
