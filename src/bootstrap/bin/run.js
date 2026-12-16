#!/usr/bin/env node
import { enableCompileCache } from 'node:module';
import { readFileSync } from 'node:fs';

// Cache compiled code of every module loaded after this point on disk, so later
// runs skip most of the JS compilation. Must run before @oclif/core is imported.
enableCompileCache();

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

const pjson = readJson('../../../package.json');

// @oclif/core checks Node against its own `engines` (>=22) on import, loading
// semver for it (~25 ms per run). Ours is stricter, so check it here with a
// plain major-version compare and switch oclif's check off. If `engines.node`
// is not a simple ">=N", leave oclif's check on.
function checkNodeVersion() {
  const minMajor = /^>=\s*(\d+)(?:\.0)*$/.exec(pjson.engines?.node ?? '')?.[1];
  if (!minMajor) return;
  if (Number(process.versions.node.split('.')[0]) < Number(minMajor)) {
    process.emitWarning(
      `Node version must be ${pjson.engines.node} to use this CLI. Current node version: ${process.versions.node}`,
    );
  }
  process.env.OCLIF_DISABLE_ENGINE_WARNING ??= '1';
}

if (process.argv[2] === '--version') {
  // Answered without oclif: importing @oclif/core alone costs ~100 ms.
  const { sha } = readJson('../../build-info.json');
  console.log(`casker-cli/${pjson.version} (${sha})`);
} else {
  checkNodeVersion();
  const { execute } = await import('@oclif/core');
  await execute({ dir: import.meta.url });
}
