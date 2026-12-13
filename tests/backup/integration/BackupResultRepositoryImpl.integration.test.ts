import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BackupResult } from '../../../src/backup/domain/entities/BackupResult.js';
import type { Status } from '../../../src/backup/domain/entities/BackupResult.js';
import type { DriverType } from '../../../src/shared/domain/value-objects/ConnectionConfig.js';
import { DataSource } from '../../../src/shared/infrastructure/persistance/config/data-source.js';
import { BackupResultRepositoryImpl } from '../../../src/backup/infrastructure/persistance/repositories/BackupResultRepositoryImpl.js';
import { createTestHistory, closeDataSource } from '../../support/sqlite.js';
import type { TestHistory } from '../../support/sqlite.js';
import { MIGRATIONS_DIR } from '../../../src/bootstrap/hooks/init/ApplicationInitialize.js';

/** A stored entry with a controlled creation time (minutes after a fixed origin). */
function entry(
  id: string,
  minute: number,
  overrides: { status?: Status; driver?: DriverType; message?: string; size?: number } = {},
): BackupResult {
  const status = overrides.status ?? 'success';
  return BackupResult.reconstitute(
    id,
    overrides.driver ?? 'postgresql',
    `/backups/${id}.dump`,
    overrides.size ?? (status === 'failed' ? 0 : 100),
    status,
    'shop',
    new Date(Date.UTC(2026, 10, 24, 12, minute, 0)),
    status === 'failed' ? (overrides.message ?? 'boom') : undefined,
  );
}

const ids = (list: BackupResult[]) => list.map((r) => r.getId());

describe('BackupResultRepositoryImpl (real sqlite + migrations)', () => {
  let history: TestHistory;
  let repository: BackupResultRepositoryImpl;

  beforeEach(async () => {
    history = await createTestHistory();
    repository = history.repository;
  });

  afterEach(async () => {
    await history.dispose();
  });

  describe('create', () => {
    it('returns the id of the stored entry', async () => {
      expect(await repository.create(entry('a', 1))).toBe('a');
    });

    it('stores a successful entry so that every field reads back unchanged', async () => {
      const original = BackupResult.succeeded('postgresql', '/b/x.dump', 12_345, 'shop');

      await repository.create(original);
      const [stored] = await repository.getAll();

      expect(stored?.getId()).toBe(original.getId());
      expect(stored?.getDriverType()).toBe('postgresql');
      expect(stored?.getFilePath()).toBe('/b/x.dump');
      expect(stored?.getSizeBytes()).toBe(12_345);
      expect(stored?.getStatus()).toBe('success');
      expect(stored?.getName()).toBe('shop');
      expect(stored?.getErrorMessage()).toBeUndefined();
      expect(stored?.getCreatedAt()).toEqual(original.getCreatedAt());
    });

    it('stores a failed entry with its error message and size 0', async () => {
      const original = BackupResult.failed(
        'postgresql',
        '/b/x.dump',
        'shop',
        'pg_dump exited with code 1',
      );

      await repository.create(original);
      const [stored] = await repository.getAll();

      expect(stored?.getStatus()).toBe('failed');
      expect(stored?.getSizeBytes()).toBe(0);
      expect(stored?.getErrorMessage()).toBe('pg_dump exited with code 1');
    });

    it('keeps the creation time to the millisecond', async () => {
      const at = new Date('2026-11-24T12:34:56.789Z');
      await repository.create(
        BackupResult.reconstitute('t', 'postgresql', 'f', 1, 'success', 'db', at),
      );

      const [stored] = await repository.getAll();
      expect(stored?.getCreatedAt().toISOString()).toBe('2026-11-24T12:34:56.789Z');
    });

    it('stores sizes above 4 GB without losing precision', async () => {
      const size = 5 * 1024 ** 3 + 7;
      await repository.create(entry('big', 1, { size }));

      expect((await repository.getAll())[0]?.getSizeBytes()).toBe(size);
    });

    it('stores quotes, unicode and SQL-looking text verbatim', async () => {
      const message = `it's "bad"; DROP TABLE backup_result; -- ёжик 🐘`;
      await repository.create(entry('x', 1, { status: 'failed', message }));

      expect((await repository.getAll())[0]?.getErrorMessage()).toBe(message);
      expect(await repository.getAll()).toHaveLength(1);
    });

    it('rejects a duplicate id and keeps the original entry', async () => {
      await repository.create(entry('dup', 1, { size: 111 }));

      await expect(repository.create(entry('dup', 2, { size: 222 }))).rejects.toThrow();

      const all = await repository.getAll();
      expect(all).toHaveLength(1);
      expect(all[0]?.getSizeBytes()).toBe(111);
    });
  });

  describe('getAll', () => {
    it('returns an empty list for an empty history', async () => {
      expect(await repository.getAll()).toEqual([]);
    });

    it('returns every stored entry', async () => {
      for (let i = 0; i < 25; i++) await repository.create(entry(`e${i}`, i));

      expect(await repository.getAll()).toHaveLength(25);
    });

    // KNOWN DEFECT (audit A-06): getAll has no ORDER BY (backup-list-spec FR-7). Remove `.fails` once fixed.
    it.fails('returns the newest entry first', async () => {
      await repository.create(entry('old', 1));
      await repository.create(entry('mid', 2));
      await repository.create(entry('new', 3));

      expect(ids(await repository.getAll())).toEqual(['new', 'mid', 'old']);
    });
  });

  describe('find: limit', () => {
    beforeEach(async () => {
      for (let i = 1; i <= 5; i++) await repository.create(entry(`e${i}`, i));
    });

    it('returns at most `limit` entries', async () => {
      expect(await repository.find(3)).toHaveLength(3);
    });

    it('returns everything when the limit is larger than the history', async () => {
      expect(await repository.find(100)).toHaveLength(5);
    });

    it('returns exactly one entry for limit 1', async () => {
      expect(await repository.find(1)).toHaveLength(1);
    });

    it('returns nothing for limit 0', async () => {
      expect(await repository.find(0)).toEqual([]);
    });

    it('returns an empty list for an empty history', async () => {
      const empty = await createTestHistory();
      try {
        expect(await empty.repository.find(10)).toEqual([]);
      } finally {
        await empty.dispose();
      }
    });
  });

  describe('find: ordering', () => {
    it('returns the newest entry first', async () => {
      await repository.create(entry('old', 1));
      await repository.create(entry('new', 3));
      await repository.create(entry('mid', 2));

      expect(ids(await repository.find(10))).toEqual(['new', 'mid', 'old']);
    });

    it('does not depend on the insertion order', async () => {
      await repository.create(entry('c', 3));
      await repository.create(entry('a', 1));
      await repository.create(entry('b', 2));

      expect(ids(await repository.find(10))).toEqual(['c', 'b', 'a']);
    });

    it('applies the limit after ordering: the newest N, not the first N inserted', async () => {
      for (let i = 1; i <= 5; i++) await repository.create(entry(`e${i}`, i));

      expect(ids(await repository.find(2))).toEqual(['e5', 'e4']);
    });

    it('orders by the exact time, not by the id', async () => {
      await repository.create(entry('zzz', 1));
      await repository.create(entry('aaa', 2));

      expect(ids(await repository.find(10))).toEqual(['aaa', 'zzz']);
    });
  });

  describe('find: filters', () => {
    beforeEach(async () => {
      await repository.create(entry('ok-pg-1', 1));
      await repository.create(entry('bad-pg-2', 2, { status: 'failed' }));
      await repository.create(entry('ok-my-3', 3, { driver: 'mysql' }));
      await repository.create(entry('bad-my-4', 4, { driver: 'mysql', status: 'failed' }));
      await repository.create(entry('ok-pg-5', 5));
    });

    it('filters by status', async () => {
      expect(ids(await repository.find(10, 'failed'))).toEqual(['bad-my-4', 'bad-pg-2']);
      expect(ids(await repository.find(10, 'success'))).toEqual(['ok-pg-5', 'ok-my-3', 'ok-pg-1']);
    });

    it('filters by driver', async () => {
      expect(ids(await repository.find(10, undefined, 'mysql'))).toEqual(['bad-my-4', 'ok-my-3']);
      expect(ids(await repository.find(10, undefined, 'postgresql'))).toEqual([
        'ok-pg-5',
        'bad-pg-2',
        'ok-pg-1',
      ]);
    });

    it('requires both filters to match when combined', async () => {
      expect(ids(await repository.find(10, 'failed', 'mysql'))).toEqual(['bad-my-4']);
      expect(ids(await repository.find(10, 'success', 'postgresql'))).toEqual([
        'ok-pg-5',
        'ok-pg-1',
      ]);
    });

    it('returns everything without filters', async () => {
      expect(await repository.find(10)).toHaveLength(5);
    });

    it('returns an empty list when nothing matches', async () => {
      const onlyPg = await createTestHistory();
      try {
        await onlyPg.repository.create(entry('only', 1));
        expect(await onlyPg.repository.find(10, 'failed')).toEqual([]);
        expect(await onlyPg.repository.find(10, undefined, 'mysql')).toEqual([]);
      } finally {
        await onlyPg.dispose();
      }
    });

    it('applies the limit to the filtered set, newest first', async () => {
      expect(ids(await repository.find(1, 'success'))).toEqual(['ok-pg-5']);
      expect(ids(await repository.find(2, 'success', 'postgresql'))).toEqual([
        'ok-pg-5',
        'ok-pg-1',
      ]);
    });

    it('keeps the error message of failed entries in filtered results', async () => {
      const [failed] = await repository.find(1, 'failed', 'postgresql');
      expect(failed?.getErrorMessage()).toBe('boom');
    });
  });

  describe('persistence', () => {
    it('keeps entries after the connection is closed and reopened', async () => {
      await repository.create(entry('kept', 1));
      closeDataSource(history.dataSource);

      const reopened = new DataSource();
      const previous = process.env['CASKER_DATA_DIR'];
      process.env['CASKER_DATA_DIR'] = history.dir;
      try {
        reopened.initialize();
        reopened.runMigrations(MIGRATIONS_DIR);
        const again = new BackupResultRepositoryImpl(reopened.getDatabase(), { log: () => {} });

        expect(ids(await again.getAll())).toEqual(['kept']);
      } finally {
        if (previous === undefined) delete process.env['CASKER_DATA_DIR'];
        else process.env['CASKER_DATA_DIR'] = previous;
        closeDataSource(reopened);
        // history.dispose() would close the first (already closed) client again
        await history.dispose();
      }
    });

    it('running the migrations twice does not lose data', async () => {
      await repository.create(entry('kept', 1));

      history.dataSource.runMigrations(MIGRATIONS_DIR);

      expect(ids(await repository.getAll())).toEqual(['kept']);
    });

    it('histories in different data dirs are independent', async () => {
      const other = await createTestHistory();
      try {
        await repository.create(entry('mine', 1));

        expect(await other.repository.getAll()).toEqual([]);
      } finally {
        await other.dispose();
      }
    });
  });
});
