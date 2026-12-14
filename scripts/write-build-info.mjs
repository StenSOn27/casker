import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const sha = process.env.GITHUB_SHA ?? execSync('git rev-parse HEAD').toString().trim();

writeFileSync('dist/build-info.json', JSON.stringify({ sha }));
