import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Isolated SQLite data dir for perf runs: never touch the user's real history DB.
export const PERF_DATA_DIR = resolve(process.env.PERF_DATA_DIR || '.perf-data/data');

export function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

export function summarizeSamples(samplesMs) {
  const count = samplesMs.length;
  const sum = samplesMs.reduce((acc, v) => acc + v, 0);
  const mean = count ? sum / count : 0;
  const variance = count ? samplesMs.reduce((acc, v) => acc + (v - mean) ** 2, 0) / count : 0;

  return {
    count,
    minMs: count ? Math.min(...samplesMs) : 0,
    maxMs: count ? Math.max(...samplesMs) : 0,
    meanMs: Number(mean.toFixed(2)),
    stddevMs: Number(Math.sqrt(variance).toFixed(2)),
    p50Ms: Number(percentile(samplesMs, 50).toFixed(2)),
    p95Ms: Number(percentile(samplesMs, 95).toFixed(2)),
    p99Ms: Number(percentile(samplesMs, 99).toFixed(2)),
  };
}

// nodeArgs (e.g. --import, --cpu-prof) go to the node process running the CLI,
// so they need the built dist entry point.
export function runCliCommand(args, envOverrides = {}, nodeArgs = []) {
  const binPath = resolve('dist/bootstrap/bin/run.js');
  const hasDist = existsSync(binPath);
  if (nodeArgs.length && !hasDist) {
    throw new Error('dist/ is missing: run `npm run build` before profiling');
  }
  const command = hasDist ? process.execPath : 'npx';
  const commandArgs = hasDist
    ? [...nodeArgs, binPath, ...args]
    : ['tsx', 'src/bootstrap/bin/run.ts', ...args];

  const t0 = performance.now();
  const res = spawnSync(command, commandArgs, {
    encoding: 'utf8',
    // Default 1 MiB kills the child on large `--json` output (S4 on 10k rows is ~3 MiB).
    maxBuffer: 256 * 1024 * 1024,
    // CASKER_DATA_DIR goes last so neither the shell nor callers can point a
    // perf run at the real history database.
    env: { ...process.env, ...envOverrides, CASKER_DATA_DIR: PERF_DATA_DIR },
  });
  const elapsedMs = Number((performance.now() - t0).toFixed(2));

  return {
    status: res.status ?? 1,
    elapsedMs,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

export function writeJson(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n');
}

export function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

export function getFileSizeBytes(filePath) {
  return existsSync(filePath) ? statSync(filePath).size : 0;
}
