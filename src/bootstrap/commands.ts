import type {
  BackupListItem,
  ListBackupQuery,
} from '../backup/application/queries/ListBackupQuery.js';
import type { CreateBackupCommand } from '../backup/application/commands/CreateBackupCommand.js';
import type { RestoreCommand } from '../restore/application/commands/RestoreCommand.js';
import type { ConnectionCommand } from '../connection/application/commands/ConnectionCommand.js';
import type { Handler } from '../shared/application/handlers/Handler.js';
import CreateBackupCliCommand from '../backup/presentation/cli/CreateBackupCliCommand.js';
import ListBackupCliCommand from '../backup/presentation/cli/ListBackupCliCommand.js';
import ConnectionCliCommand from '../connection/presentation/cli/ConnectionCliCommand.js';
import RestoreCliCommand from '../restore/presentation/cli/RestoreCliCommand.js';
import type { CommandExecutorFactory } from '../shared/domain/factories/CommandExecutorFactory.js';

// Composition roots are imported only inside createHandler(), so a command
// loads its own dependency graph (drizzle, engines, executors) and nothing
// else; `--help` and `--version` load none of them.

let executorFactory: Promise<CommandExecutorFactory> | undefined;

function getExecutorFactory(): Promise<CommandExecutorFactory> {
  executorFactory ??=
    import('../shared/infrastructure/factories/CommandExecutorFactoryImpl.js').then(
      ({ CommandExecutorFactoryImpl }) => new CommandExecutorFactoryImpl(),
    );
  return executorFactory;
}

class CreateBackup extends CreateBackupCliCommand {
  protected async createHandler(): Promise<Handler<CreateBackupCommand, string>> {
    const { composeCreateBackupHandler } = await import('./compose/backup/ComposeCreateBackup.js');
    return composeCreateBackupHandler(await getExecutorFactory());
  }
}

class ListBackup extends ListBackupCliCommand {
  protected async createHandler(): Promise<Handler<ListBackupQuery, BackupListItem[]>> {
    const { composeListBackupHandler } = await import('./compose/backup/ComposeListBackup.js');
    return composeListBackupHandler();
  }
}

class Restore extends RestoreCliCommand {
  protected async createHandler(): Promise<Handler<RestoreCommand, void>> {
    const { composeRestoreHandler } = await import('./compose/restore/ComposeRestoreHandler.js');
    return composeRestoreHandler(await getExecutorFactory());
  }
}

class Connection extends ConnectionCliCommand {
  protected async createHandler(): Promise<Handler<ConnectionCommand, void>> {
    const { composeConnectionHandler } =
      await import('./compose/connection/ComposeConnectionHandler.js');
    return composeConnectionHandler(await getExecutorFactory());
  }
}

export const COMMANDS = {
  backup: CreateBackup,
  'backup:list': ListBackup,
  restore: Restore,
  connection: Connection,
};
