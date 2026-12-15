import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { writeJson } from './lib.js';

function dirSizeBytes(targetPath) {
  if (!existsSync(targetPath)) return 0;
  const st = statSync(targetPath);
  if (st.isFile()) return st.size;
  let total = 0;
  for (const entry of readdirSync(targetPath)) {
    total += dirSizeBytes(join(targetPath, entry));
  }
  return total;
}

const outDir = resolve(process.env.PERF_OUT_DIR || 'bench/results/baseline');
const footprint = {
  distBytes: dirSizeBytes(resolve('dist')),
  perfDataBytes: dirSizeBytes(resolve('.perf-data')),
  nodeModulesBytes: dirSizeBytes(resolve('node_modules')),
};

writeJson(resolve(outDir, 'footprint.json'), footprint);
console.log(JSON.stringify(footprint, null, 2));
