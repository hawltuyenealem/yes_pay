import fs from 'node:fs';
import path from 'node:path';
import { getDatabase } from './connection.js';

export interface MigrationStatus {
  name: string;
  applied: boolean;
  applied_at?: number;
}

export function getMigrationsDir(): string {
  return path.join(process.cwd(), 'migrations');
}

/**
 * Ensures schema_migrations tracking table exists
 */
function ensureMigrationTable(): void {
  const db = getDatabase();
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      applied_at INTEGER NOT NULL
    );
  `);
}

/**
 * Returns all migration status records (applied and pending)
 */
export function getMigrationStatus(): MigrationStatus[] {
  ensureMigrationTable();
  const db = getDatabase();
  const dir = getMigrationsDir();

  if (!fs.existsSync(dir)) {
    return [];
  }

  const appliedRows = db.prepare('SELECT name, applied_at FROM schema_migrations ORDER BY id ASC').all() as {
    name: string;
    applied_at: number;
  }[];

  const appliedMap = new Map<string, number>(appliedRows.map((r) => [r.name, r.applied_at]));

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  return files.map((file) => ({
    name: file,
    applied: appliedMap.has(file),
    applied_at: appliedMap.get(file),
  }));
}

/**
 * Executes all pending migrations in sequential order
 */
export function runMigrations(): { appliedCount: number; appliedMigrations: string[] } {
  ensureMigrationTable();
  const db = getDatabase();
  const dir = getMigrationsDir();

  if (!fs.existsSync(dir)) {
    console.warn(`[Migrator] Migrations directory not found at: ${dir}`);
    return { appliedCount: 0, appliedMigrations: [] };
  }

  const statuses = getMigrationStatus();
  const pending = statuses.filter((s) => !s.applied);

  if (pending.length === 0) {
    return { appliedCount: 0, appliedMigrations: [] };
  }

  const appliedMigrations: string[] = [];

  const runAllPending = db.transaction(() => {
    const insertMigration = db.prepare(
      'INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)'
    );

    for (const item of pending) {
      const filePath = path.join(dir, item.name);
      const sql = fs.readFileSync(filePath, 'utf-8');

      db.exec(sql);
      insertMigration.run(item.name, Math.floor(Date.now() / 1000));
      appliedMigrations.push(item.name);
      console.log(`[Migrator] Applied migration: ${item.name}`);
    }
  });

  runAllPending();

  return {
    appliedCount: appliedMigrations.length,
    appliedMigrations,
  };
}

/**
 * Drops all tables and re-executes all migrations from scratch
 */
export function resetDatabase(): void {
  const db = getDatabase();

  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    )
    .all() as { name: string }[];

  db.transaction(() => {
    db.exec('PRAGMA foreign_keys = OFF;');
    for (const table of tables) {
      db.exec(`DROP TABLE IF EXISTS "${table.name}";`);
    }
    db.exec('PRAGMA foreign_keys = ON;');
  })();

  console.log('[Migrator] Database tables cleared. Re-running all migrations...');
  runMigrations();
}
