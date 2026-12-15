// Preloaded into the CLI process (node --import) by profile.js. On exit it
// records the CLI's own CPU time and memory, which the parent cannot see.
import { writeFileSync } from 'node:fs';

const out = process.env.PERF_METRICS_FILE;

if (out) {
  process.on('exit', () => {
    const ru = process.resourceUsage();
    const mem = process.memoryUsage();
    const main = process.threadCpuUsage();
    writeFileSync(
      out,
      JSON.stringify({
        // Whole process: all threads (main, GC, JIT, libuv pool), can exceed wall.
        cpuUserMs: ru.userCPUTime / 1000,
        cpuSystemMs: ru.systemCPUTime / 1000,
        // Main JS thread only: the basis for the CPU-vs-wait split.
        mainCpuMs: (main.user + main.system) / 1000,
        // resourceUsage().maxRSS is in kilobytes on every platform.
        maxRssMB: ru.maxRSS / 1024,
        heapUsedMB: mem.heapUsed / 1024 / 1024,
        heapTotalMB: mem.heapTotal / 1024 / 1024,
      }),
    );
  });
}
