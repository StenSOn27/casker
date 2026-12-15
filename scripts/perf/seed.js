import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rowsCount = Number(process.env.PERF_ROWS || 1000);
const outDir = resolve('.perf-data');
mkdirSync(outDir, { recursive: true });

const fixturePath = resolve(outDir, 'seed-manifest.json');
const payload = Array.from({ length: rowsCount }, (_, i) => ({
  id: i + 1,
  name: `record_${i + 1}`,
  checksum: `${(i * 2654435761) >>> 0}`,
}));

writeFileSync(
  fixturePath,
  JSON.stringify(
    { rowsCount, generatedAt: new Date().toISOString(), sampleCount: payload.length },
    null,
    2,
  ) + '\n',
);
console.log(`Seeded fixture manifest with ${rowsCount} records at ${fixturePath}`);
