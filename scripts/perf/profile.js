import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { writeJson } from './lib.js';

const outDir = resolve(process.env.PERF_OUT_DIR || 'bench/results/baseline');
const profDir = resolve(outDir, 'profiles');
mkdirSync(profDir, { recursive: true });

const memBefore = process.memoryUsage();
const cpuBefore = process.cpuUsage();
const t0 = performance.now();

const child = spawnSync(
  process.execPath,
  ['--cpu-prof', `--cpu-prof-dir=${profDir}`, 'dist/bootstrap/bin/run.js', '--version'],
  { encoding: 'utf8' },
);

const wallMs = Number((performance.now() - t0).toFixed(2));
const cpuDiff = process.cpuUsage(cpuBefore);
const memAfter = process.memoryUsage();

const summary = {
  exitCode: child.status ?? 1,
  wallMs,
  cpuUserMs: Number((cpuDiff.user / 1000).toFixed(2)),
  cpuSystemMs: Number((cpuDiff.system / 1000).toFixed(2)),
  memoryBeforeMB: {
    rss: Number((memBefore.rss / 1024 / 1024).toFixed(2)),
    heapUsed: Number((memBefore.heapUsed / 1024 / 1024).toFixed(2)),
  },
  memoryAfterMB: {
    rss: Number((memAfter.rss / 1024 / 1024).toFixed(2)),
    heapUsed: Number((memAfter.heapUsed / 1024 / 1024).toFixed(2)),
  },
  profilesDir: profDir,
};

writeJson(resolve(outDir, 'profile.json'), summary);
console.log(JSON.stringify(summary, null, 2));
