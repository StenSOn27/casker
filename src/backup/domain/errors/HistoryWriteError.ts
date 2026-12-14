export class HistoryWriteError extends Error {
  constructor(filePath: string, reason: string) {
    super(`Backup file created at ${filePath}, but saving it to history failed: ${reason}`);
    this.name = 'HistoryWriteError';
  }
}
