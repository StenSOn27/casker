import { and, desc, eq } from 'drizzle-orm';
import { closeHistoryDatabase, type HistoryDatabase } from './database.js';
import { backupResultModel, type BackupResultRow } from './schema.js';
import type {
  BackupHistory,
  BackupHistoryQuery,
  BackupRecord,
  BackupStatus,
  HistoryLogger,
} from './types.js';

const silentLogger: HistoryLogger = { log: () => {} };

/**
 * {@link BackupHistory} over an already opened and migrated SQLite database.
 * Both dependencies are injected, so callers (and tests) decide where the
 * database lives and where diagnostics go; {@link createBackupHistory} wires
 * the default setup.
 */
export class SqliteBackupHistory implements BackupHistory {
  constructor(
    private readonly db: HistoryDatabase,
    private readonly logger: HistoryLogger = silentLogger,
  ) {}

  async add(record: BackupRecord): Promise<string> {
    try {
      await this.db.insert(backupResultModel).values(toRow(record));
    } catch (err) {
      this.logger.log(`history write failed id=${record.id}`);
      throw err;
    }
    this.logger.log(`history write ok id=${record.id}`);
    return record.id;
  }

  async list(query: BackupHistoryQuery = {}): Promise<BackupRecord[]> {
    const { status, driverType, limit } = query;
    const select = this.db
      .select()
      .from(backupResultModel)
      .where(
        and(
          status !== undefined ? eq(backupResultModel.status, status) : undefined,
          driverType !== undefined ? eq(backupResultModel.driverType, driverType) : undefined,
        ),
      )
      .orderBy(desc(backupResultModel.createdAt));

    const rows = limit === undefined ? await select : await select.limit(limit);
    return rows.map(toRecord);
  }

  close(): void {
    closeHistoryDatabase(this.db);
  }
}

function toRow(record: BackupRecord): BackupResultRow {
  return {
    id: record.id,
    driverType: record.driverType,
    filePath: record.filePath,
    sizeBytes: record.sizeBytes,
    status: record.status,
    name: record.name,
    errorMessage: record.errorMessage ?? null,
    createdAt: record.createdAt.toISOString(),
  };
}

function toRecord(row: BackupResultRow): BackupRecord {
  return {
    id: row.id,
    driverType: row.driverType,
    filePath: row.filePath,
    sizeBytes: row.sizeBytes,
    status: row.status as BackupStatus,
    name: row.name,
    createdAt: new Date(row.createdAt),
    errorMessage: row.errorMessage ?? undefined,
  };
}
