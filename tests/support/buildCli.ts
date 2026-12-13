import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { CLI_ENTRY } from './cli.js';

/** Vitest globalSetup for the e2e project: builds the CLI once so e2e runs what ships. */
export default function setup(): void {
  const build = spawnSync('npm', ['run', 'build'], { shell: true, encoding: 'utf8' });
  if (build.status !== 0) {
    throw new Error(`npm run build failed:\n${build.stdout}\n${build.stderr}`);
  }
  if (!existsSync(CLI_ENTRY)) throw new Error(`built CLI not found at ${CLI_ENTRY}`);
}
