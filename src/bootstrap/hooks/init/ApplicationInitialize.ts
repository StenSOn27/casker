import path from 'node:path';
import type { Hook } from '@oclif/core';
import { dataSource } from '../../../shared/infrastructure/persistance/config/data-source.js';

export const MIGRATIONS_DIR = path.join(
  import.meta.dirname,
  '../../../backup/infrastructure/persistance/migrations',
);

const hook: Hook<'init'> = async function () {
  dataSource.initialize();
  dataSource.runMigrations(MIGRATIONS_DIR);
};

export default hook;
