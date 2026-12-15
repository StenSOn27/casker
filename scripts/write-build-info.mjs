import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

function resolveSha() {
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return process.env.GITHUB_SHA || process.env.COMMIT_SHA || 'unknown';
  }
}

const sha = resolveSha();

mkdirSync('dist', { recursive: true });
writeFileSync('dist/build-info.json', JSON.stringify({ sha }, null, 2) + '\n');
