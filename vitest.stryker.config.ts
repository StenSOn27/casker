import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Same as vitest.config.ts: run the workspace package from source.
  resolve: {
    alias: {
      '@casker/backup-history': path.resolve('packages/backup-history/src/index.ts'),
    },
  },
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/**/unit/**/*.unit.test.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/**/integration/**/*.integration.test.ts'],
          exclude: ['tests/**/*.db.integration.test.ts'],
        },
      },
    ],
  },
});
