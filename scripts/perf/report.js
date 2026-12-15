import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { readJson } from './lib.js';

const dir = resolve(process.env.PERF_OUT_DIR || 'bench/results/baseline');

console.log(`# Performance Report (${dir})\n`);
for (const name of ['S1', 'S2', 'S4']) {
  const file = resolve(dir, `${name}.json`);
  if (!existsSync(file)) continue;
  const data = readJson(file);
  console.log(
    `- **${name}** (${data.args.join(' ')}): p50=${data.timing.p50Ms}ms, p95=${data.timing.p95Ms}ms, p99=${data.timing.p99Ms}ms, stddev=${data.timing.stddevMs}ms, failures=${data.failures}`,
  );
}

const profFile = resolve(dir, 'profile.json');
if (existsSync(profFile)) {
  const prof = readJson(profFile);
  console.log(`\n## Profile (CLI process, median of ${prof.runsPerScenario} runs)`);
  for (const [name, s] of Object.entries(prof.scenarios ?? {})) {
    console.log(
      `- **${name}**: wall=${s.wall.p50Ms}ms, mainThreadCpu=${s.mainThreadCpuMs}ms, wait=${s.waitMs}ms (cpu share ${s.mainThreadCpuShare}), processCpu=${s.cpuMs}ms (user ${s.cpuUserMs} / sys ${s.cpuSystemMs}), maxRss=${s.maxRssMB.p50}MB (max ${s.maxRssMB.max}), heapUsed=${s.heapUsedMB}MB, failures=${s.failures}`,
    );
  }
}
