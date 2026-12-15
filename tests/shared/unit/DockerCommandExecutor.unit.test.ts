import { describe, expect, it } from 'vitest';
import { DockerCommandExecutor } from '../../../src/shared/infrastructure/executors/DockerCommandExecutor.js';

class RecordingDockerExecutor extends DockerCommandExecutor {
  calls: { bin: string; args: string[]; env: NodeJS.ProcessEnv }[] = [];

  protected override async run(bin: string, args: string[], env: NodeJS.ProcessEnv) {
    this.calls.push({ bin, args, env });
  }
}

describe('DockerCommandExecutor', () => {
  it('forwards spec env into the container by name, keeping the value off argv', async () => {
    const executor = new RecordingDockerExecutor('pg');

    await executor.execute({ bin: 'pg_dump', args: ['-d', 'shop'], env: { PGPASSWORD: 'secret' } });

    const [call] = executor.calls;
    expect(call?.bin).toBe('docker');
    expect(call?.args).toEqual(['exec', '-i', '-e', 'PGPASSWORD', 'pg', 'pg_dump', '-d', 'shop']);
    expect(call?.args.join(' ')).not.toContain('secret');
    expect(call?.env['PGPASSWORD']).toBe('secret');
  });

  it('adds no -e flags when the spec has no env', async () => {
    const executor = new RecordingDockerExecutor('pg');

    await executor.execute({ bin: 'pg_isready', args: [], env: {} });

    expect(executor.calls[0]?.args).toEqual(['exec', '-i', 'pg', 'pg_isready']);
  });
});
