import os from 'node:os';
import path from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';

// Tests must never touch the developer's real casker history (sqlite) or
// local databases: sqlite goes to a temp dir, DB settings come from .env.test.
const testEnv = {
  ...loadEnv('test', process.cwd(), 'TEST_'),
  CASKER_DATA_DIR: path.join(os.tmpdir(), 'casker-test-data'),
};

// Tests run the workspace package from source, so they don't need a build first.
const workspaceAliases = {
  '@casker/backup-history': path.resolve('packages/backup-history/src/index.ts'),
};

export default defineConfig({
  resolve: { alias: workspaceAliases },
  test: {
    passWithNoTests: true,
    env: testEnv,
    coverage: {
      provider: 'v8',
      reportOnFailure: true,
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: './coverage',
      include: ['src/**/*.ts', 'packages/*/src/**/*.ts'],
      exclude: [
        'src/bootstrap/**',
        'src/**/migrations/**',
        'src/**/*.d.ts',
        'src/shared/infrastructure/persistance/config/**',
      ],
    },
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/**/*.unit.test.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/**/*.integration.test.ts', 'packages/*/tests/**/*.integration.test.ts'],
          // tests that need the docker databases live in the integration-db project
          exclude: [...configDefaults.exclude, 'tests/**/*.db.integration.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        test: {
          name: 'integration-db',
          include: ['tests/**/*.db.integration.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 120_000,
        },
      },
      {
        test: {
          name: 'e2e',
          globalSetup: ['tests/support/buildCli.ts'],
          include: ['tests/**/*.e2e.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 120_000,
          fileParallelism: true,
        },
      },
    ],
  },
});
