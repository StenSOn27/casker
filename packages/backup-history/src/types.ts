/** Outcome of one backup attempt. */
export type BackupStatus = 'success' | 'failed';

/** One stored backup attempt. The package does not know casker's domain types. */
export interface BackupRecord {
  /** Caller-provided unique id (casker uses a UUID). */
  id: string;
  /** Database driver the backup was made for, e.g. `postgresql`. */
  driverType: string;
  /** Path of the backup file; empty when the attempt failed before writing one. */
  filePath: string;
  sizeBytes: number;
  status: BackupStatus;
  /** Name of the backed-up database. */
  name: string;
  createdAt: Date;
  /** Reason of a failed attempt. */
  errorMessage?: string | undefined;
}

/** Filter for {@link BackupHistory.list}. All fields are optional and combined with AND. */
export interface BackupHistoryQuery {
  status?: BackupStatus | undefined;
  driverType?: string | undefined;
  /** Maximum number of records; omit to get every matching record. */
  limit?: number | undefined;
}

/** Persistent history of backup attempts. */
export interface BackupHistory {
  /** Stores a record and returns its id. Rejects if the write fails. */
  add(record: BackupRecord): Promise<string>;
  /** Matching records, newest first (by `createdAt`). */
  list(query?: BackupHistoryQuery): Promise<BackupRecord[]>;
  /** Releases the underlying database. The instance must not be used afterwards. */
  close(): void;
}

/** Minimal logger the package writes to; casker passes its own. */
export interface HistoryLogger {
  log(message: string): void;
}

export interface BackupHistoryOptions {
  /** Directory of the database file; created if missing. */
  dataDir: string;
  /** Database file name inside `dataDir`. Default: `casker.db`. */
  fileName?: string | undefined;
  /** Receives write diagnostics. Default: discards them. */
  logger?: HistoryLogger | undefined;
}
