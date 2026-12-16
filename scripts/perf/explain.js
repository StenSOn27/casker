// EXPLAIN QUERY PLAN for the exact SQL `backup list` runs. The built casker
// adapter is wired to @casker/backup-history with an injected drizzle handle
// whose logger captures every query, so the SQL can't drift from what the app
// actually executes. Needs `npm run build` first.
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { SqliteBackupHistory } from '@casker/backup-history/sqlite';
import { PERF_DATA_DIR, percentile, writeJson } from './lib.js';

const outDir = resolve(process.env.PERF_OUT_DIR || 'bench/results/baseline');
const timingRuns = Number(process.env.PERF_EXPLAIN_RUNS || 50);
const dbPath = join(PERF_DATA_DIR, 'casker.db');

const repoUrl = pathToFileURL(
  resolve('dist/backup/infrastructure/persistance/repositories/BackupResultRepositoryImpl.js'),
).href;
const { BackupResultRepositoryImpl } = await import(repoUrl);

const client = new DatabaseSync(dbPath, { readOnly: true });
let captured = [];
const db = drizzle({
  client,
  logger: { logQuery: (sql, params) => captured.push({ sql, params }) },
});
const repo = new BackupResultRepositoryImpl(new SqliteBackupHistory(db));

// Every repository call `backup list` can make, by flag combination.
const cases = [
  ['list (default --limit 10)', () => repo.find(10)],
  ['list --limit 50', () => repo.find(50)],
  ['list --status failed', () => repo.find(10, 'failed')],
  ['list --driver mysql', () => repo.find(10, undefined, 'mysql')],
  ['list --status failed --driver mysql', () => repo.find(10, 'failed', 'mysql')],
  ['list --all', () => repo.getAll()],
  ['list --all --status failed', () => repo.getAll('failed')],
];

const totalRows = client.prepare('SELECT COUNT(*) AS n FROM backup_result').get().n;
const indexes = client
  .prepare(
    "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'backup_result'",
  )
  .all()
  .map((r) => ({ name: r.name, sql: r.sql ?? '(auto, PRIMARY KEY)' }));

const results = [];
for (const [label, run] of cases) {
  captured = [];
  const rows = await run();
  const { sql, params } = captured[0];

  const plan = client
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all(...params)
    .map((r) => r.detail);

  const stmt = client.prepare(sql);
  const times = [];
  for (let i = 0; i < timingRuns; i += 1) {
    const t0 = performance.now();
    stmt.all(...params);
    times.push(performance.now() - t0);
  }

  results.push({
    label,
    sql,
    params,
    rowsReturned: rows.length,
    plan,
    // `SCAN t USING INDEX i` walks the index in order and stops at LIMIT, so only
    // a SCAN without an index is a full table scan.
    fullScan: plan.some((d) => /^SCAN backup_result\b/.test(d) && !/\bUSING\b.*\bINDEX\b/.test(d)),
    indexUsed:
      plan.map((d) => d.match(/\bUSING (?:COVERING )?INDEX (\S+)/)?.[1]).find(Boolean) ?? null,
    tempSort: plan.some((d) => d.includes('USE TEMP B-TREE FOR ORDER BY')),
    sqlP50Ms: Number(percentile(times, 50).toFixed(3)),
  });
}
client.close();

writeJson(resolve(outDir, 'explain.json'), { dbPath, totalRows, indexes, queries: results });

console.log(`backup_result: ${totalRows} rows`);
console.log(`indexes: ${indexes.map((i) => i.name).join(', ') || 'none'}\n`);
for (const r of results) {
  console.log(`${r.label}  -> ${r.rowsReturned} rows, sql p50 ${r.sqlP50Ms}ms`);
  for (const d of r.plan) console.log(`    ${d}`);
}
