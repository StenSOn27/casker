import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/backup/infrastructure/persistance/entities/BackupResultModel.ts',
  out: './src/backup/infrastructure/persistance/migrations',
});
