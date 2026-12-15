import { resolve } from 'node:path';
import { runCliCommand, summarizeSamples, writeJson } from './lib.js';

const outDir = resolve(process.env.PERF_OUT_DIR || 'bench/results/baseline');
const mode = process.env.PERF_MODE || 'read';

function buildS2Args() {
  if (mode === 'backup' && process.env.PERF_DB_HOST) {
    return [
      'backup',
      '-t',
      process.env.PERF_DB_TYPE || 'postgresql',
      '-h',
      process.env.PERF_DB_HOST,
      '-p',
      process.env.PERF_DB_PORT || '5432',
      '-U',
      process.env.PERF_DB_USER || 'postgres',
      '-d',
      process.env.PERF_DB_NAME || 'casker_perf',
      '-e',
      process.env.PERF_DB_EXEC || 'local',
      '-o',
      process.env.PERF_BACKUP_OUT || '.perf-data/backups',
    ];
  }

  return ['backup', 'list', '--limit', '50', '--json'];
}

function buildS4Args() {
  if (mode === 'backup' && process.env.PERF_DB_HOST) {
    return buildS2Args();
  }

  return ['backup', 'list', '--all', '--json'];
}

const scenarios = {
  S1: {
    args: ['--version'],
    iterations: Number(process.env.PERF_S1_ITERATIONS || process.env.PERF_ITERATIONS || 15),
  },
  S2: {
    args: buildS2Args(),
    iterations: Number(process.env.PERF_S2_ITERATIONS || process.env.PERF_ITERATIONS || 15),
  },
  S4: {
    args: buildS4Args(),
    iterations: Number(process.env.PERF_S4_ITERATIONS || 25),
  },
};

for (const [name, cfg] of Object.entries(scenarios)) {
  const durations = [];
  let failures = 0;

  for (let i = 0; i < cfg.iterations; i += 1) {
    const res = runCliCommand(cfg.args, { CASKER_TRACE: '1' });
    durations.push(res.elapsedMs);
    if (res.status !== 0) failures += 1;
  }

  const report = {
    scenario: name,
    mode,
    args: cfg.args,
    iterations: cfg.iterations,
    failures,
    timing: summarizeSamples(durations),
    rawDurationsMs: durations,
  };

  writeJson(resolve(outDir, `${name}.json`), report);
  console.log(
    `${name}: p50=${report.timing.p50Ms}ms p95=${report.timing.p95Ms}ms p99=${report.timing.p99Ms}ms failures=${failures}`,
  );
}
