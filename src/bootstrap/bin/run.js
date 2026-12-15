#!/usr/bin/env node
import { enableCompileCache } from 'node:module';
import { readFileSync } from 'node:fs';

// Cache compiled code of every module loaded after this point on disk, so later
// runs skip most of the JS compilation. Must run before @oclif/core is imported.
enableCompileCache();

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

if (process.argv[2] === '--version') {
  // Answered without oclif: importing @oclif/core alone costs ~100 ms.
  const { version } = readJson('../../../package.json');
  const { sha } = readJson('../../build-info.json');
  console.log(`casker-cli/${version} (${sha})`);
} else {
  const { execute } = await import('@oclif/core');
  await execute({ dir: import.meta.url });
}
