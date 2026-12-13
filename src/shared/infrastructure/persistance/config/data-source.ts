import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import envPaths from 'env-paths';
import { drizzle, type NodeSQLiteDatabase } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';

export type Database = NodeSQLiteDatabase;

export class DataSource {
  private db?: Database;

  initialize(): void {
    if (this.db) return;

    const dataDir = process.env['CASKER_DATA_DIR'] ?? envPaths('casker', { suffix: '' }).data;
    mkdirSync(dataDir, { recursive: true });

    const client = new DatabaseSync(path.join(dataDir, 'casker.db'));
    this.db = drizzle({ client });
  }

  runMigrations(pathToMigrations: string): void {
    migrate(this.getDatabase(), { migrationsFolder: pathToMigrations });
  }

  getDatabase(): Database {
    if (!this.db) throw new Error('DataSource is not initialized');
    return this.db;
  }
}

export const dataSource = new DataSource();
