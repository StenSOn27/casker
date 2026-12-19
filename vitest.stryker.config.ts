import { defineConfig } from 'vitest/config';

export default defineConfig({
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
