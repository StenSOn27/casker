import { resolve } from 'node:path';
import { runCliCommand, summarizeSamples, writeJson } from './lib.js';
import { getScenarios, mode, warmupRuns } from './scenarios.js';

const outDir = resolve(process.env.PERF_OUT_DIR || 'bench/results/baseline');
const scenarios = getScenarios();

for (const [name, cfg] of Object.entries(scenarios)) {
  const durations = [];
  let failures = 0;

  // Warm-up runs fill the OS file cache and are not recorded.
  for (let i = 0; i < warmupRuns; i += 1) runCliCommand(cfg.args);

  for (let i = 0; i < cfg.iterations; i += 1) {
    const res = runCliCommand(cfg.args);
    durations.push(res.elapsedMs);
    if (res.status !== 0) failures += 1;
  }

  const report = {
    scenario: name,
    mode,
    args: cfg.args,
    iterations: cfg.iterations,
    warmupRuns,
    failures,
    timing: summarizeSamples(durations),
    rawDurationsMs: durations,
  };

  writeJson(resolve(outDir, `${name}.json`), report);
  console.log(
    `${name}: p50=${report.timing.p50Ms}ms p95=${report.timing.p95Ms}ms p99=${report.timing.p99Ms}ms failures=${failures}`,
  );
}
