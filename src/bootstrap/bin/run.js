#!/usr/bin/env node
import { execute } from '@oclif/core';
import { readFileSync } from 'node:fs';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

if (process.argv[2] === '--version') {
  const { version } = readJson('../../../package.json');
  const { sha } = readJson('../../build-info.json');
  console.log(`casker-cli/${version} (${sha})`);
} else {
  await execute({ dir: import.meta.url });
}
