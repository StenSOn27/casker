import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { percentile, runCliCommand, summarizeSamples, writeJson } from './lib.js';
import { getScenarios, mode, warmupRuns } from './scenarios.js';

const outDir = resolve(process.env.PERF_OUT_DIR || 'bench/results/baseline');
const profilesRoot = resolve(outDir, 'profiles');
const runs = Number(process.env.PERF_PROFILE_RUNS || 30);
const preload = pathToFileURL(resolve('scripts/perf/child-metrics.js')).href;
const metricsFile = resolve('.perf-data', 'child-metrics.json');

const round = (v) => Number(v.toFixed(2));
const median = (values) => round(percentile(values, 50));

// Old profiles would otherwise pile up next to the new ones.
rmSync(profilesRoot, { recursive: true, force: true });

const result = { mode, runsPerScenario: runs, warmupRuns, scenarios: {} };

for (const [name, cfg] of Object.entries(getScenarios())) {
  for (let i = 0; i < warmupRuns; i += 1) runCliCommand(cfg.args);

  const samples = [];
  let failures = 0;
  for (let i = 0; i < runs; i += 1) {
    rmSync(metricsFile, { force: true });
    const res = runCliCommand(cfg.args, { PERF_METRICS_FILE: metricsFile }, ['--import', preload]);
    if (res.status !== 0) {
      failures += 1;
      continue;
    }
    const m = JSON.parse(readFileSync(metricsFile, 'utf8'));
    const cpuMs = m.cpuUserMs + m.cpuSystemMs;
    // Wall time is measured by the parent and includes process spawn. Whatever
    // the main JS thread did not spend on CPU it spent waiting (I/O, child
    // processes, idle event loop, process start/teardown).
    samples.push({ wallMs: res.elapsedMs, ...m, cpuMs, waitMs: res.elapsedMs - m.mainCpuMs });
  }

  const pick = (key) => samples.map((s) => s[key]);
  const wallMedian = median(pick('wallMs'));
  const mainCpuMedian = median(pick('mainCpuMs'));

  // One separate run with the V8 CPU profiler: it adds overhead, so it is kept
  // out of the measured samples above.
  const profDir = resolve(profilesRoot, name);
  mkdirSync(profDir, { recursive: true });
  runCliCommand(cfg.args, {}, ['--cpu-prof', `--cpu-prof-dir=${profDir}`]);

  result.scenarios[name] = {
    args: cfg.args,
    failures,
    wall: summarizeSamples(pick('wallMs')),
    cpuUserMs: median(pick('cpuUserMs')),
    cpuSystemMs: median(pick('cpuSystemMs')),
    cpuMs: median(pick('cpuMs')),
    mainThreadCpuMs: mainCpuMedian,
    waitMs: median(pick('waitMs')),
    // Share of wall time the main thread was on CPU; the rest is waiting.
    mainThreadCpuShare: wallMedian ? round(mainCpuMedian / wallMedian) : 0,
    maxRssMB: { p50: median(pick('maxRssMB')), max: round(Math.max(...pick('maxRssMB'))) },
    heapUsedMB: median(pick('heapUsedMB')),
    heapTotalMB: median(pick('heapTotalMB')),
    profilesDir: profDir,
  };

  const s = result.scenarios[name];
  console.log(
    `${name}: wall p50=${s.wall.p50Ms}ms mainCpu=${s.mainThreadCpuMs}ms wait=${s.waitMs}ms share=${s.mainThreadCpuShare} processCpu=${s.cpuMs}ms (user ${s.cpuUserMs} / sys ${s.cpuSystemMs}) maxRss=${s.maxRssMB.p50}MB failures=${failures}`,
  );
}

writeJson(resolve(outDir, 'profile.json'), result);
