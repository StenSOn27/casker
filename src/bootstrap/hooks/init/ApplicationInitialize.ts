import path from 'node:path';
import type { Hook } from '@oclif/core';
import { DataSource } from '../../../shared/infrastructure/persistance/config/data-source.js';

export const MIGRATIONS_DIR = path.join(
  import.meta.dirname,
  '../../../backup/infrastructure/persistance/migrations',
);

export const dataSource = new DataSource();

const hook: Hook<'init'> = async function () {
  dataSource.initialize();
  dataSource.runMigrations(MIGRATIONS_DIR);
};

export default hook;
