import type { CommandSpec } from '../../domain/interfaces/CommandExecutor.js';
import { BaseCommandExecutor } from './BaseCommandExecutor.js';

export class DockerCommandExecutor extends BaseCommandExecutor {
  constructor(private readonly containerName: string) {
    super();
    this.containerName = containerName;
  }
  async execute(command: CommandSpec): Promise<void> {
    // `-e NAME` without a value makes docker read it from its own env, so secrets stay off argv
    const envFlags = Object.keys(command.env).flatMap((name) => ['-e', name]);
    await this.run(
      'docker',
      ['exec', '-i', ...envFlags, this.containerName, command.bin, ...command.args],
      { ...process.env, ...command.env },
      command.stdoutFile,
      command.stdinFile,
    );
  }
}
