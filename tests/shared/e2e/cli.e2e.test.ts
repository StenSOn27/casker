import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSandbox } from '../../support/cli.js';
import type { CliSandbox } from '../../support/cli.js';

describe('casker CLI (built binary)', () => {
  let sandbox: CliSandbox;

  beforeEach(async () => {
    sandbox = await createSandbox();
  });

  afterEach(async () => {
    await sandbox.dispose();
  });

  it('--help exits 0 and lists every command', async () => {
    const result = await sandbox.run(['--help']);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('backup');
    expect(result.stdout).toContain('connection');
    expect(result.stdout).toContain('restore');
    expect(result.stderr).toBe('');
  });

  it('--version prints the package version', async () => {
    const { version } = (await import('../../../package.json', { with: { type: 'json' } })).default;

    const result = await sandbox.run(['--version']);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`casker-cli/${version}`);
  });

  it.each(['backup', 'backup:list', 'connection', 'restore'])(
    '%s --help describes the command and its flags',
    async (command) => {
      const result = await sandbox.run([command, '--help']);

      expect(result.code).toBe(0);
      expect(result.stdout).toMatch(/USAGE|FLAGS/);
    },
  );

  it('an unknown command exits non-zero with an explanation on stderr', async () => {
    const result = await sandbox.run(['no-such-command']);

    expect(result.code).not.toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/no-such-command/);
  });

  it('starting the CLI creates the history database only in CASKER_DATA_DIR', async () => {
    const { readdir } = await import('node:fs/promises');

    await sandbox.run(['backup:list']);

    expect(await readdir(sandbox.dataDir)).toContain('casker.db');
    expect(await readdir(sandbox.workDir)).toEqual([]);
  });
});
