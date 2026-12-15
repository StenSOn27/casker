import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PERF_DATA_DIR, getFileSizeBytes, runCliCommand, writeJson } from './lib.js';

const rowsCount = Number(process.env.PERF_ROWS || 10000);
const seed = Number(process.env.PERF_SEED || 42);
// Fixed anchor so created_at values are identical between runs.
const BASE_TIME_MS = Date.UTC(2026, 0, 1);

if (!Number.isInteger(rowsCount) || rowsCount < 0) {
  throw new Error(`PERF_ROWS must be a non-negative integer, got ${process.env.PERF_ROWS}`);
}

// mulberry32: small deterministic PRNG, same seed -> same dataset.
function createRng(initial) {
  let a = initial >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicUuid(rng) {
  const hex = Array.from({ length: 32 }, () => Math.floor(rng() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

// 1. Reset to a known state: the perf database is always rebuilt from scratch.
rmSync(PERF_DATA_DIR, { recursive: true, force: true });
mkdirSync(PERF_DATA_DIR, { recursive: true });

// 2. Let the CLI itself create the schema, so the seeded DB matches what the
//    app's migrations produce (including drizzle's migration journal).
const init = runCliCommand(['backup', 'list', '--json']);
if (init.status !== 0) {
  throw new Error(`CLI failed to initialise perf database:\n${init.stderr}`);
}

const dbPath = join(PERF_DATA_DIR, 'casker.db');
const db = new DatabaseSync(dbPath);

// 3. Insert rows deterministically in one transaction.
const rng = createRng(seed);
const drivers = ['postgresql', 'mysql'];
const insert = db.prepare(
  `INSERT INTO backup_result (id, driverType, filePath, sizeBytes, status, name, errorMessage, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
);

const counts = { success: 0, failed: 0, postgresql: 0, mysql: 0 };

db.exec('BEGIN');
try {
  for (let i = 0; i < rowsCount; i += 1) {
    const driverType = drivers[Math.floor(rng() * drivers.length)];
    const failed = rng() < 0.1;
    const status = failed ? 'failed' : 'success';
    const dbName = `db_${Math.floor(rng() * 20)}`;
    // Spread records over time, newest last, with jitter so ordering is non-trivial.
    const createdAt = new Date(BASE_TIME_MS + i * 60_000 + Math.floor(rng() * 30_000));
    const stamp = createdAt.toISOString().replace(/[:.]/g, '-');
    const name = `${dbName}_${stamp}`;
    const sizeBytes = failed ? 0 : Math.floor(rng() * 500 * 1024 * 1024);
    const filePath = failed ? '' : `/backups/${driverType}/${name}.dump`;
    const errorMessage = failed ? 'pg_dump: error: connection timed out' : null;

    insert.run(
      deterministicUuid(rng),
      driverType,
      filePath,
      sizeBytes,
      status,
      name,
      errorMessage,
      createdAt.toISOString(),
    );
    counts[status] += 1;
    counts[driverType] += 1;
  }
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}

const { n: actualRows } = db.prepare('SELECT COUNT(*) AS n FROM backup_result').get();
db.close();

if (actualRows !== rowsCount) {
  throw new Error(`Expected ${rowsCount} rows in backup_result, found ${actualRows}`);
}

const manifest = {
  seed,
  rowsCount: actualRows,
  dbPath,
  dbSizeBytes: getFileSizeBytes(dbPath),
  distribution: counts,
};
writeJson(join(PERF_DATA_DIR, '..', 'seed-manifest.json'), manifest);
console.log(
  `Seeded ${actualRows} backup_result rows (seed=${seed}, ${manifest.dbSizeBytes} bytes) into ${dbPath}`,
);
