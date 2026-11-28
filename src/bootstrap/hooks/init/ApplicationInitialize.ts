import type { Hook } from '@oclif/core';
import { dataSource } from '../../../shared/infrastructure/persistance/config/data-source.js';

const hook: Hook<'init'> = async function () {
  dataSource.initialize();
  dataSource.runMigrations();
};

export default hook;
