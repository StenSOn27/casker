import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { makeTempDir, removeDir } from './fixtures.js';
import { hasLocalTool, pgSettings } from './postgres.js';
import type { Mode } from './postgres.js';

/** The built CLI. `tests/support/buildCli.ts` builds it before the e2e run. */
export const CLI_ENTRY = join(process.cwd(), 'dist', 'bootstrap', 'bin', 'run.js');

export interface CliResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export interface CliSandbox {
  /** Isolated casker data dir (sqlite history), passed as CASKER_DATA_DIR. */
  dataDir: string;
  /** Working directory of the CLI process: relative paths such as ./backups land here. */
  workDir: string;
  run(args: string[], env?: Record<string, string>): Promise<CliResult>;
  /** Parsed `backup:list --json` output. */
  history(extraArgs?: string[]): Promise<HistoryItem[]>;
  dispose(): Promise<void>;
}

export interface HistoryItem {
  id: string;
  driverType: string;
  filePath: string;
  sizeBytes: number;
  status: 'success' | 'failed';
  name: string;
  createdAt: string;
  errorMessage?: string;
}

const TIMEOUT_MS = 90_000;

function cleanEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  // never inherit the developer's own postgres settings
  for (const key of Object.keys(env)) if (key.startsWith('PG')) delete env[key];
  return { ...env, NO_COLOR: '1', FORCE_COLOR: '0', ...extra };
}

/** Runs the built CLI as a separate process and collects exit code, stdout and stderr. */
export function runCli(
  args: string[],
  options: { cwd: string; env?: Record<string, string> },
): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_ENTRY, ...args], {
      cwd: options.cwd,
      env: cleanEnv(options.env ?? {}),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));

    const timer = setTimeout(() => {
      child.kill();
      reject(
        new Error(`casker ${args.join(' ')} timed out.\nstdout: ${stdout}\nstderr: ${stderr}`),
      );
    }, TIMEOUT_MS);

    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

export async function createSandbox(): Promise<CliSandbox> {
  const dataDir = await makeTempDir('casker-e2e-data-');
  const workDir = await makeTempDir('casker-e2e-work-');
  const run = (args: string[], env: Record<string, string> = {}) =>
    runCli(args, { cwd: workDir, env: { CASKER_DATA_DIR: dataDir, ...env } });

  return {
    dataDir,
    workDir,
    run,
    async history(extraArgs = []) {
      const result = await run(['backup:list', '--json', ...extraArgs]);
      if (result.code !== 0) throw new Error(`backup:list failed: ${result.stderr}`);
      return JSON.parse(result.stdout) as HistoryItem[];
    },
    async dispose() {
      await removeDir(dataDir);
      await removeDir(workDir);
    },
  };
}

export interface FlagOptions {
  host?: string;
  port?: number | string;
  username?: string;
  password?: string;
  type?: string;
  /** Replaces the container flag in docker mode; `null` leaves it out. */
  container?: string | null;
}

/**
 * Connection flags for the test database in the given mode.
 * local: host tools against the published port, docker: tools inside the container.
 */
export function connectionFlags(mode: Mode, database: string, o: FlagOptions = {}): string[] {
  const s = pgSettings();
  const flags = [
    '-t',
    o.type ?? 'postgresql',
    '-h',
    o.host ?? '127.0.0.1',
    '-p',
    String(o.port ?? (mode === 'local' ? s.hostPort : 5432)),
    '-U',
    o.username ?? s.user,
    '-d',
    database,
    '-e',
    mode,
  ];
  if (o.password !== undefined) flags.push('-P', o.password);
  if (mode === 'docker' && o.container !== null) flags.push('-c', o.container ?? s.container);
  return flags;
}

/** Env needed by host tools: the only way to give them the password today (audit A-01). */
export function modeEnv(mode: Mode): Record<string, string> {
  return mode === 'local' ? { PGPASSWORD: pgSettings().password } : {};
}

export function backupFlags(mode: Mode, database: string, outputDir?: string, o?: FlagOptions) {
  return [...connectionFlags(mode, database, o), ...(outputDir ? ['-o', outputDir] : [])];
}

export function restoreFlags(mode: Mode, database: string, file: string, o?: FlagOptions) {
  return [...connectionFlags(mode, database, o), '-f', file];
}

/** Modes that can run on this machine (local needs the postgres client tools). */
export function availableModes(): Mode[] {
  const localReady = ['pg_dump', 'pg_restore', 'pg_isready'].every(hasLocalTool);
  if (!localReady) console.warn('postgres client tools not found on PATH: local mode e2e skipped');
  return localReady ? ['local', 'docker'] : ['docker'];
}

export const BACKUP_ID_OUTPUT = /^Backup created successfully! Backup ID: ([0-9a-f-]{36})\n$/;

export interface ProcessLogLine {
  id: string;
  user: string;
  message: string;
}

export function processLogLines(stderr: string): ProcessLogLine[] {
  return [...stderr.matchAll(/^\[([0-9a-f-]{36}) user=([^\]]+)\] (.*)$/gm)].map((m) => ({
    id: m[1]!,
    user: m[2]!,
    message: m[3]!,
  }));
}
