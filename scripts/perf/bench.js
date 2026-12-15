import { resolve } from 'node:path';
import { runCliCommand, summarizeSamples, writeJson } from './lib.js';

const iterations = Number(process.env.PERF_ITERATIONS || 15);
const outDir = resolve(process.env.PERF_OUT_DIR || 'bench/results/baseline');

const scenarios = {
  S1: ['--version'],
  S2: ['--help'],
  S4: ['--version'],
};

for (const [name, args] of Object.entries(scenarios)) {
  const durations = [];
  let failures = 0;

  for (let i = 0; i < iterations; i += 1) {
    const res = runCliCommand(args, { CASKER_TRACE: '1' });
    durations.push(res.elapsedMs);
    if (res.status !== 0) failures += 1;
  }

  const report = {
    scenario: name,
    args,
    iterations,
    failures,
    timing: summarizeSamples(durations),
    rawDurationsMs: durations,
  };

  writeJson(resolve(outDir, `${name}.json`), report);
  console.log(
    `${name}: p50=${report.timing.p50Ms}ms p95=${report.timing.p95Ms}ms p99=${report.timing.p99Ms}ms failures=${failures}`,
  );
}
