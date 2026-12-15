import envPaths from 'env-paths';
import { createBackupHistory, type BackupHistory } from '@casker/backup-history';
import { LoggerImpl } from '../shared/infrastructure/logger/LoggerImpl.js';

/** Where casker keeps its history: `CASKER_DATA_DIR`, or the OS data dir. */
export function resolveDataDir(): string {
  return process.env['CASKER_DATA_DIR'] ?? envPaths('casker', { suffix: '' }).data;
}

let history: BackupHistory | undefined;

/**
 * Opens the backup history on first use and reuses it afterwards. Only the
 * commands that read or write history call this (through their composition
 * roots), so the rest of the CLI never loads the package or its database.
 */
export function getBackupHistory(): BackupHistory {
  history ??= createBackupHistory({ dataDir: resolveDataDir(), logger: new LoggerImpl() });
  return history;
}
