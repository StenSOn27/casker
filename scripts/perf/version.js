// Environment snapshot for benchmark results: which casker, which commit,
// which Node and which machine produced the numbers. Needs no build.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import { resolve } from 'node:path';
import { writeJson } from './lib.js';

const outDir = resolve(process.env.PERF_OUT_DIR || 'bench/results/baseline');

function git(args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

function packageVersion(path) {
  try {
    return JSON.parse(readFileSync(resolve(path), 'utf8')).version;
  } catch {
    return null;
  }
}

const status = git(['status', '--porcelain']);
const cpus = os.cpus();

const environment = {
  casker: packageVersion('package.json'),
  backupHistory: packageVersion('packages/backup-history/package.json'),
  drizzleOrm: packageVersion('node_modules/drizzle-orm/package.json'),
  oclifCore: packageVersion('node_modules/@oclif/core/package.json'),
  git: {
    sha: git(['rev-parse', 'HEAD']),
    branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
    dirty: status === null ? null : status.length > 0,
  },
  node: process.version,
  v8: process.versions.v8,
  os: `${os.type()} ${os.release()}`,
  platform: `${process.platform}-${process.arch}`,
  cpu: { model: cpus[0]?.model.trim() ?? null, cores: cpus.length },
  totalMemoryGB: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
  recordedAt: new Date().toISOString(),
};

console.log(JSON.stringify(environment, null, 2));

// `npm version patch|minor|major` runs this script as its `version` lifecycle
// hook; writing a file then would leave the tree dirty after the bump.
if (process.env.npm_command !== 'version') {
  writeJson(resolve(outDir, 'environment.json'), environment);
}
