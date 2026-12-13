import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { backupFlags, createSandbox } from '../../support/cli.js';
import type { CliSandbox, HistoryItem } from '../../support/cli.js';
import { pgSettings, requirePostgres } from '../../support/postgres.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

beforeAll(async () => {
  await requirePostgres();
});

describe('casker backup list', () => {
  let sandbox: CliSandbox;
  const list = (...args: string[]) => sandbox.run(['backup:list', ...args]);

  /** One real successful and one real failed backup, in this order (docker mode). */
  async function seedHistory(): Promise<void> {
    const ok = await sandbox.run([
      'backup',
      ...backupFlags('docker', pgSettings().adminDatabase, 'dumps'),
    ]);
    expect(ok.code).toBe(0);
    const bad = await sandbox.run([
      'backup',
      ...backupFlags('docker', 'casker_missing_db', 'dumps'),
    ]);
    expect(bad.code).toBe(1);
  }

  beforeEach(async () => {
    sandbox = await createSandbox();
  });

  afterEach(async () => {
    await sandbox.dispose();
  });

  describe('empty history', () => {
    it('prints "No backups found." and exits 0', async () => {
      const result = await list();

      expect(result.code).toBe(0);
      expect(result.stdout).toBe('No backups found.\n');
      expect(result.stderr).toBe('');
    });

    it('--json prints an empty array', async () => {
      const result = await list('--json');

      expect(result.code).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual([]);
    });

    it('also works with the space-separated form `backup list`', async () => {
      const result = await sandbox.run(['backup', 'list']);

      expect(result.code).toBe(0);
      expect(result.stdout).toBe('No backups found.\n');
    });
  });

  describe('table output', () => {
    beforeEach(seedHistory);

    it('shows one line per entry, newest first, with status, size, driver, date and database', async () => {
      const result = await list();

      expect(result.code).toBe(0);
      expect(result.stderr).toBe('');
      const lines = result.stdout.split('\n').filter((l) => l.trim() !== '');
      const rows = lines.filter((l) => !l.trim().startsWith('error:'));
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatch(
        /^[0-9a-f]{8}\s+failed\s+0 B\s+postgresql\s+\w{3}, \d{2} \w{3} \d{4} .* GMT\s+casker_missing_db/,
      );
      expect(rows[1]).toMatch(
        /^[0-9a-f]{8}\s+success\s+[\d.]+ (B|KB|MB)\s+postgresql\s+.* GMT\s+casker_test/,
      );
    });

    it('prints the error line under a failed entry only', async () => {
      const result = await list();

      const lines = result.stdout.split('\n');
      const failedAt = lines.findIndex((l) => /\bfailed\b/.test(l));
      expect(lines[failedAt + 1]).toMatch(/^\s+error: .*exited with code \d+/);
      expect(result.stdout.match(/error:/g)).toHaveLength(1);
    });

    it('--status failed shows only failed entries', async () => {
      const result = await list('--status', 'failed');

      expect(result.stdout).toContain('failed');
      expect(result.stdout).not.toContain('success');
    });

    it('-s success shows only successful entries', async () => {
      const result = await list('-s', 'success');

      expect(result.stdout).toContain('success');
      expect(result.stdout).not.toContain('failed');
      expect(result.stdout).not.toContain('error:');
    });

    it('--limit 1 shows only the newest entry', async () => {
      const result = await list('--limit', '1');

      expect(result.stdout).toContain('casker_missing_db');
      expect(result.stdout).not.toContain('casker_test');
    });

    it('filters match nothing: "No backups found." and exit 0', async () => {
      const result = await list('--status', 'success', '--driver', 'mysql');

      expect(result.code).toBe(0);
      expect(result.stdout).toBe('No backups found.\n');
    });

    it('-d postgresql combined with -s failed requires both to match', async () => {
      const result = await list('-d', 'postgresql', '-s', 'failed');

      const rows = result.stdout.split('\n').filter((l) => /^[0-9a-f]{8}\s/.test(l));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toContain('failed');
    });
  });

  describe('--json output', () => {
    beforeEach(seedHistory);

    it('prints a valid JSON array with the complete data of every entry', async () => {
      const result = await list('--json');

      expect(result.code).toBe(0);
      expect(result.stderr).toBe('');
      const items = JSON.parse(result.stdout) as HistoryItem[];
      expect(items).toHaveLength(2);
      for (const item of items) {
        expect(item.id).toMatch(UUID);
        expect(item.driverType).toBe('postgresql');
        expect(new Date(item.createdAt).toISOString()).toBe(item.createdAt);
        expect(item.filePath).toMatch(/\.dump$/);
      }
    });

    it('lists the newest entry first', async () => {
      const items = await sandbox.history();

      expect(items.map((i) => i.status)).toEqual(['failed', 'success']);
      expect(items[0]!.createdAt >= items[1]!.createdAt).toBe(true);
    });

    it('a failed item carries errorMessage and size 0, a successful one does not', async () => {
      const [failed, success] = await sandbox.history();

      expect(failed?.sizeBytes).toBe(0);
      expect(failed?.errorMessage).toMatch(/exited with code \d+/);
      expect(success?.sizeBytes).toBeGreaterThan(0);
      expect(success).not.toHaveProperty('errorMessage');
    });

    it('--limit, --status and --driver apply to the JSON as well', async () => {
      expect(await sandbox.history(['-l', '1'])).toHaveLength(1);
      expect((await sandbox.history(['-s', 'failed'])).map((i) => i.status)).toEqual(['failed']);
      expect(await sandbox.history(['-d', 'mysql'])).toEqual([]);
    });

    it('--all shows every entry', async () => {
      expect(await sandbox.history(['--all'])).toHaveLength(2);
    });

    it('--all ignores --limit', async () => {
      expect(await sandbox.history(['--all', '--limit', '1'])).toHaveLength(2);
    });

    // KNOWN DEFECT (audit A-06): --all ignores --status/--driver and does not sort.
    // Remove `.fails` once fixed.
    it.fails('--all applies --status and returns the newest first', async () => {
      const items = await sandbox.history(['--all', '--status', 'failed']);

      expect(items.map((i) => i.status)).toEqual(['failed']);
    });

    it('the list command does not change the history', async () => {
      await list();
      await list('--json');

      expect(await sandbox.history()).toHaveLength(2);
    });
  });

  describe('flag validation', () => {
    it('--limit with a non-integer exits 2', async () => {
      const result = await list('--limit', 'abc');

      expect(result.code).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain('Expected an integer');
    });

    it('an unknown flag exits 2', async () => {
      const result = await list('--bogus');

      expect(result.code).toBe(2);
      expect(result.stderr).toMatch(/Nonexistent flag: --bogus/);
    });

    // backup-list-spec FR-8 is [Planned]: audit A-13. Remove `.fails` once implemented.
    it.fails.each([
      ['--status', 'foo'],
      ['--driver', 'foo'],
      ['--limit', '0'],
      ['--limit', '-5'],
    ])(
      '%s %s is rejected with a non-zero exit and an error naming the flag',
      async (flag, value) => {
        const result = await list(`${flag}=${value}`);

        expect(result.code).not.toBe(0);
        expect(result.stderr).toContain(flag.replace('--', ''));
      },
    );
  });
});
