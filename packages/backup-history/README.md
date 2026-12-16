# @casker/backup-history

History of backup attempts for casker, stored in SQLite (`node:sqlite` + Drizzle ORM). The package
owns the schema and the migrations and knows nothing about casker's domain: casker maps its
`BackupResult` entity to `BackupRecord` in an adapter and wires the package in `src/bootstrap`.

Internal workspace package: it is not published, casker ships it inside its own tarball
(`bundleDependencies`). See
[ADR-0010](../../docs/adr/0010-extract-backup-history-into-workspace-package.md).

## Usage

```ts
import { createBackupHistory } from '@casker/backup-history';

const history = createBackupHistory({
  dataDir: '/path/to/data', // created if missing
  fileName: 'casker.db', // optional, default casker.db
  logger: { log: (m) => console.error(m) }, // optional, default: silent
});

await history.add({
  id: crypto.randomUUID(),
  driverType: 'postgresql',
  filePath: '/backups/shop.dump',
  sizeBytes: 1024,
  status: 'success',
  name: 'shop',
  createdAt: new Date(),
});

const latest = await history.list({ limit: 10 }); // newest first
const failed = await history.list({ status: 'failed', driverType: 'postgresql' }); // no limit: all
history.close();
```

`createBackupHistory` opens the file and applies pending migrations. To control the database
yourself (for example to attach a Drizzle query logger), inject it through the `sqlite` entry:

```ts
import {
  SqliteBackupHistory,
  openHistoryDatabase,
  migrateHistoryDatabase,
} from '@casker/backup-history/sqlite';

const db = openHistoryDatabase('/path/to/data');
migrateHistoryDatabase(db);
const history = new SqliteBackupHistory(db, logger);
```

## API

Main entry `@casker/backup-history`: the contract casker depends on.

| Export                                  | Kind      | Purpose                                               |
| --------------------------------------- | --------- | ----------------------------------------------------- |
| `BackupRecord`, `BackupStatus`          | types     | One stored attempt                                    |
| `BackupHistory`                         | interface | `add`, `list`, `close`                                |
| `BackupHistoryQuery`                    | type      | `status`, `driverType`, `limit` (omit for all)        |
| `BackupHistoryOptions`, `HistoryLogger` | types     | Dependencies of `createBackupHistory`                 |
| `createBackupHistory(options)`          | function  | Open + migrate + wire; the package's composition root |

Entry `@casker/backup-history/sqlite`: the SQLite implementation, for injecting your own database
(package tests, `scripts/perf/explain.js`).

| Export                                                                                     | Kind            | Purpose                                         |
| ------------------------------------------------------------------------------------------ | --------------- | ----------------------------------------------- |
| `SqliteBackupHistory`                                                                      | class           | Implementation; takes the database and a logger |
| `openHistoryDatabase`, `migrateHistoryDatabase`, `closeHistoryDatabase`, `HistoryDatabase` | functions, type | Lower-level database access                     |
| `MIGRATIONS_DIR`                                                                           | constant        | Folder of the SQL migrations                    |

## Development

Run from the repository root:

| Command                                       | What it does                                                  |
| --------------------------------------------- | ------------------------------------------------------------- |
| `npm run build -w @casker/backup-history`     | Compile to `dist` with `.d.ts` (also part of `npm run build`) |
| `npm run typecheck -w @casker/backup-history` | Type-check sources and tests                                  |
| `npm run db:generate`                         | Generate a migration from `src/schema.ts`                     |
| `npx vitest run packages/backup-history`      | Run the package tests                                         |

Table and column names are kept as the first casker migration created them, so databases written by
earlier casker versions open unchanged.
