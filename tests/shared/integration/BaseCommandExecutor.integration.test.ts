import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalCommandExecutor } from '../../../src/shared/infrastructure/executors/LocalCommandExecutor.js';
import { makeTempDir, removeDir } from '../../support/fixtures.js';

const node = process.execPath;
const run = (script: string, extra: Record<string, unknown> = {}) => ({
  bin: node,
  args: ['-e', script],
  env: {},
  ...extra,
});

describe('LocalCommandExecutor with stdout redirected to a file', () => {
  let dir: string;
  const executor = new LocalCommandExecutor();

  beforeEach(async () => {
    dir = await makeTempDir();
  });

  afterEach(async () => {
    await removeDir(dir);
  });

  it('writes the tool stdout into the file', async () => {
    const file = join(dir, 'out.dump');

    await executor.execute(run(`process.stdout.write('hello')`, { stdoutFile: file }));

    expect(await readFile(file, 'utf8')).toBe('hello');
  });

  it('creates missing parent directories of the file', async () => {
    const file = join(dir, 'a', 'b', 'out.dump');

    await executor.execute(run(`process.stdout.write('x')`, { stdoutFile: file }));

    expect(existsSync(file)).toBe(true);
  });

  it('rejects with "<bin> exited with code <n>" when the tool fails', async () => {
    await expect(
      executor.execute(run('process.exit(7)', { stdoutFile: join(dir, 'o') })),
    ).rejects.toThrow(`${node} exited with code 7`);
  });

  it('rejects when the binary does not exist', async () => {
    await expect(
      executor.execute({
        bin: 'casker-no-such-tool-xyz',
        args: [],
        env: {},
        stdoutFile: join(dir, 'o'),
      }),
    ).rejects.toThrow(/ENOENT/);
  });

  it('refuses to overwrite an existing file and keeps its content', async () => {
    const file = join(dir, 'out.dump');
    await writeFile(file, 'OLD');

    await expect(
      executor.execute(run(`process.stdout.write('NEW')`, { stdoutFile: file })),
    ).rejects.toThrow(/EEXIST/);
    expect(await readFile(file, 'utf8')).toBe('OLD');
  });

  it('passes the command env to the tool', async () => {
    const file = join(dir, 'env.txt');

    await executor.execute(
      run(`process.stdout.write(process.env.CASKER_TEST_VAR ?? 'unset')`, {
        stdoutFile: file,
        env: { CASKER_TEST_VAR: 'from-command' },
      }),
    );

    expect(await readFile(file, 'utf8')).toBe('from-command');
  });

  it('lets the file be deleted afterwards (handle is closed)', async () => {
    const { rm } = await import('node:fs/promises');
    const file = join(dir, 'out.dump');

    await executor.execute(run(`process.stdout.write('x')`, { stdoutFile: file }));

    await expect(rm(file)).resolves.toBeUndefined();
  });

  it('lets the partial file be deleted after a failure (handle is closed)', async () => {
    const { rm } = await import('node:fs/promises');
    const file = join(dir, 'out.dump');

    await executor.execute(run('process.exit(1)', { stdoutFile: file })).catch(() => undefined);

    await expect(rm(file)).resolves.toBeUndefined();
  });
});
