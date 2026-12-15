// Runs every test level against the docker test database and always stops it afterwards.
// Exits with the test run's status.
import { spawnSync } from 'node:child_process';

const run = (command) => spawnSync(command, { stdio: 'inherit', shell: true }).status ?? 1;

let status = run('npm run test:db:up');
if (status === 0) status = run('npm run build');
if (status === 0) status = run('npx vitest run');

const down = run('npm run test:db:down');
process.exit(status !== 0 ? status : down);
