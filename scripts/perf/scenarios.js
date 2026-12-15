// Single source of truth for perf scenarios, shared by bench.js and profile.js.
export const mode = process.env.PERF_MODE || 'read';

function backupArgs() {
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

const useBackup = mode === 'backup' && Boolean(process.env.PERF_DB_HOST);

// 200 samples: with nearest-rank, p99 is the 198th value, so it is no longer
// just the maximum (which it is for any n < 100).
const DEFAULT_ITERATIONS = 200;

function iterations(name) {
  return Number(
    process.env[`PERF_${name}_ITERATIONS`] || process.env.PERF_ITERATIONS || DEFAULT_ITERATIONS,
  );
}

export function getScenarios() {
  return {
    S1: { args: ['--version'], iterations: iterations('S1') },
    S2: {
      args: useBackup ? backupArgs() : ['backup', 'list', '--limit', '50', '--json'],
      iterations: iterations('S2'),
    },
    S4: {
      args: useBackup ? backupArgs() : ['backup', 'list', '--all', '--json'],
      iterations: iterations('S4'),
    },
  };
}

export const warmupRuns = Number(process.env.PERF_WARMUP || 3);
