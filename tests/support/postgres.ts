import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { CreateBackupCommand } from '../../src/backup/application/commands/CreateBackupCommand.js';
import type { ExecutionTarget } from '../../src/shared/domain/factories/CommandExecutorFactory.js';
import type { PostgresConnectionProps } from '../../src/shared/domain/value-objects/ConnectionConfig.js';
import { pgConnection } from './fixtures.js';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. Copy .env.test.example to .env.test and run "npm run test:db:up".`,
    );
  }
  return value;
}

/** Settings of the docker-compose test postgres (see .env.test). */
export function pgSettings() {
  return {
    user: required('TEST_PG_USER'),
    password: required('TEST_PG_PASSWORD'),
    adminDatabase: required('TEST_PG_DATABASE'),
    hostPort: Number(required('TEST_PG_PORT')),
    container: process.env['TEST_PG_CONTAINER'] ?? 'casker-test-postgres-1',
  };
}

/** Runs `docker <args>`; resolves with stdout, rejects with stderr in the message. */
export function docker(args: string[], input?: string | Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve(out)
        : reject(
            new Error(`docker ${args.slice(0, 4).join(' ')} exited with ${code}: ${err.trim()}`),
          ),
    );
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}

/** Fails fast with a clear message when the docker postgres is not up. */
export async function requirePostgres(): Promise<void> {
  const { container, user, adminDatabase } = pgSettings();
  try {
    await docker(['exec', container, 'pg_isready', '-q', '-U', user, '-d', adminDatabase]);
  } catch (error) {
    throw new Error(
      `Test postgres container "${container}" is not reachable. ` +
        `Start docker and run "npm run test:db:up". Cause: ${(error as Error).message}`,
      { cause: error },
    );
  }
}

/** Runs SQL inside the container (trusted local socket, so no password involved). */
export async function psql(database: string, sql: string): Promise<string> {
  const { container, user } = pgSettings();
  const out = await docker([
    'exec',
    '-i',
    container,
    'psql',
    '-U',
    user,
    '-d',
    database,
    '-v',
    'ON_ERROR_STOP=1',
    '-tA',
    '-c',
    sql,
  ]);
  return out.trim();
}

/** A brand new, uniquely named database so tests never share state. */
export async function createTestDatabase(): Promise<string> {
  const name = `casker_it_${randomBytes(5).toString('hex')}`;
  await psql(pgSettings().adminDatabase, `CREATE DATABASE ${name}`);
  return name;
}

export async function dropTestDatabase(name: string): Promise<void> {
  await psql(pgSettings().adminDatabase, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
}

export async function seedItems(database: string): Promise<void> {
  await psql(
    database,
    `CREATE TABLE items (id int PRIMARY KEY, name text NOT NULL);
     INSERT INTO items VALUES (1, 'alpha'), (2, 'beta'), (3, 'gamma');`,
  );
}

export async function countItems(database: string): Promise<number> {
  return Number(await psql(database, 'SELECT count(*) FROM items'));
}

export async function tableExists(database: string, table: string): Promise<boolean> {
  return (await psql(database, `SELECT to_regclass('public.${table}') IS NOT NULL`)) === 't';
}

/** `pg_restore --list` run inside the container: proves a file is a readable custom-format dump. */
export async function listDump(file: string): Promise<string> {
  const { container } = pgSettings();
  return docker(['exec', '-i', container, 'pg_restore', '--list'], await readFile(file));
}

/** The container's hostname: connecting to it (not 127.0.0.1) forces password authentication. */
export async function containerHostname(): Promise<string> {
  return (await docker(['exec', pgSettings().container, 'hostname'])).trim();
}

export function hasLocalTool(bin: string): boolean {
  return spawnSync(bin, ['--version'], { stdio: 'ignore' }).status === 0;
}

export type Mode = 'local' | 'docker';

/** How to reach the test database from the CLI in each execution mode. */
export function target(
  mode: Mode,
  database: string,
  overrides: Partial<PostgresConnectionProps> = {},
): { connection: PostgresConnectionProps; execution: ExecutionTarget } {
  const { user, hostPort, container } = pgSettings();
  if (mode === 'local') {
    return {
      connection: pgConnection({
        host: '127.0.0.1',
        port: hostPort,
        username: user,
        database,
        ...overrides,
      }),
      execution: { mode: 'local' },
    };
  }
  // inside the container postgres listens on 5432 and trusts 127.0.0.1
  return {
    connection: pgConnection({
      host: '127.0.0.1',
      port: 5432,
      username: user,
      database,
      ...overrides,
    }),
    execution: { mode: 'docker', container },
  };
}

export function backupCommand(
  mode: Mode,
  database: string,
  outputDir: string,
  overrides: Partial<PostgresConnectionProps> = {},
): CreateBackupCommand {
  return { ...target(mode, database, overrides), outputDir };
}
