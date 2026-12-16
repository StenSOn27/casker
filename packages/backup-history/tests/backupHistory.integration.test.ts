import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createBackupHistory,
  type BackupHistory,
  type BackupRecord,
  type BackupStatus,
} from '../src/index.js';
import { migrateHistoryDatabase, openHistoryDatabase, SqliteBackupHistory } from '../src/sqlite.js';

/** A record with a controlled creation time (minutes after a fixed origin). */
function record(
  id: string,
  minute: number,
  overrides: { status?: BackupStatus; driverType?: string } = {},
): BackupRecord {
  const status = overrides.status ?? 'success';
  return {
    id,
    driverType: overrides.driverType ?? 'postgresql',
    filePath: `/backups/${id}.dump`,
    sizeBytes: status === 'failed' ? 0 : 100,
    status,
    name: 'shop',
    createdAt: new Date(Date.UTC(2026, 10, 24, 12, minute, 0)),
    errorMessage: status === 'failed' ? 'boom' : undefined,
  };
}

const ids = (list: BackupRecord[]) => list.map((r) => r.id);

describe('@casker/backup-history (real sqlite + migrations)', () => {
  let dir: string;
  let history: BackupHistory;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'backup-history-'));
    history = createBackupHistory({ dataDir: dir });
  });

  afterEach(async () => {
    try {
      history.close();
    } catch {
      // closed by the test
    }
    await rm(dir, { recursive: true, force: true });
  });

  describe('createBackupHistory', () => {
    it('creates casker.db in the injected data dir, creating the dir if needed', async () => {
      const nested = join(dir, 'a', 'b');
      const h = createBackupHistory({ dataDir: nested });
      h.close();

      expect(existsSync(join(nested, 'casker.db'))).toBe(true);
    });

    it('uses the injected file name', () => {
      const h = createBackupHistory({ dataDir: dir, fileName: 'other.db' });
      h.close();

      expect(existsSync(join(dir, 'other.db'))).toBe(true);
    });
  });

  describe('add and list', () => {
    it('returns the id and reads every field back unchanged', async () => {
      const failed = record('f', 1, { status: 'failed', driverType: 'mysql' });

      expect(await history.add(failed)).toBe('f');
      expect(await history.list()).toEqual([failed]);
    });

    it('reads a missing error message back as undefined', async () => {
      await history.add(record('ok', 1));

      const [stored] = await history.list();
      expect(stored?.errorMessage).toBeUndefined();
    });

    it('rejects a duplicate id and keeps the first record', async () => {
      await history.add(record('dup', 1));

      await expect(history.add(record('dup', 2))).rejects.toThrow();
      expect(await history.list()).toHaveLength(1);
    });

    it('lists newest first regardless of insertion order', async () => {
      await history.add(record('mid', 5));
      await history.add(record('old', 1));
      await history.add(record('new', 9));

      expect(ids(await history.list())).toEqual(['new', 'mid', 'old']);
    });

    it('returns an empty list for an empty history', async () => {
      expect(await history.list()).toEqual([]);
      expect(await history.list({ limit: 5 })).toEqual([]);
    });
  });

  describe('list query', () => {
    beforeEach(async () => {
      await history.add(record('ok-pg-1', 1));
      await history.add(record('fail-pg-2', 2, { status: 'failed' }));
      await history.add(record('ok-my-3', 3, { driverType: 'mysql' }));
      await history.add(record('fail-my-4', 4, { status: 'failed', driverType: 'mysql' }));
      await history.add(record('ok-pg-5', 5));
    });

    it('without a limit returns every record', async () => {
      expect(await history.list()).toHaveLength(5);
    });

    it('limits to the newest records', async () => {
      expect(ids(await history.list({ limit: 2 }))).toEqual(['ok-pg-5', 'fail-my-4']);
    });

    it('filters by status', async () => {
      expect(ids(await history.list({ status: 'failed' }))).toEqual(['fail-my-4', 'fail-pg-2']);
    });

    it('filters by driver type', async () => {
      expect(ids(await history.list({ driverType: 'mysql' }))).toEqual(['fail-my-4', 'ok-my-3']);
    });

    it('combines status, driver type and limit', async () => {
      expect(
        ids(await history.list({ status: 'success', driverType: 'postgresql', limit: 1 })),
      ).toEqual(['ok-pg-5']);
    });

    it('treats undefined filter fields as absent', async () => {
      expect(await history.list({ status: undefined, driverType: undefined })).toHaveLength(5);
    });
  });

  describe('durability', () => {
    it('keeps records after the database is closed and reopened', async () => {
      await history.add(record('kept', 1));
      history.close();

      history = createBackupHistory({ dataDir: dir });

      expect(ids(await history.list())).toEqual(['kept']);
    });

    it('running the migrations again does not lose data', async () => {
      await history.add(record('kept', 1));
      history.close();

      const db = openHistoryDatabase(dir);
      migrateHistoryDatabase(db);
      migrateHistoryDatabase(db);
      history = new SqliteBackupHistory(db);

      expect(ids(await history.list())).toEqual(['kept']);
    });

    it('histories in different data dirs are independent', async () => {
      const otherDir = await mkdtemp(join(tmpdir(), 'backup-history-'));
      const other = createBackupHistory({ dataDir: otherDir });
      try {
        await history.add(record('mine', 1));

        expect(await other.list()).toEqual([]);
      } finally {
        other.close();
        await rm(otherDir, { recursive: true, force: true });
      }
    });
  });

  describe('injected logger', () => {
    it('logs successful and failed writes', async () => {
      const messages: string[] = [];
      history.close();
      history = createBackupHistory({ dataDir: dir, logger: { log: (m) => messages.push(m) } });

      await history.add(record('a', 1));
      await expect(history.add(record('a', 2))).rejects.toThrow();

      expect(messages).toEqual(['history write ok id=a', 'history write failed id=a']);
    });
  });
});
