import Database from 'libsql';
import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// Ensure Linux containers expose system CA bundle to Rustls/libsql
if (!process.env.SSL_CERT_FILE && fs.existsSync('/etc/ssl/certs/ca-certificates.crt')) {
  process.env.SSL_CERT_FILE = '/etc/ssl/certs/ca-certificates.crt';
}

type LibsqlInstance = InstanceType<typeof Database> & { sync?: () => void };

let dbInstance: LibsqlInstance | null = null;
let currentDbPath: string | null = null;

export function getDataDir(): string {
  const dir = path.resolve(process.cwd(), process.env.DATA_DIR || './data');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getUploadsDir(): string {
  const dir = path.join(getDataDir(), 'uploads');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function syncTurso(db: unknown = dbInstance): void {
  const target = db as LibsqlInstance | null;
  if (target?.sync && process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN) {
    try {
      target.sync();
    } catch (err) {
      console.error('Turso sync error:', err);
    }
  }
}

export function getDb(overridePath?: string): DatabaseSync {
  const targetPath =
    overridePath ||
    process.env.KHATA_DB_PATH ||
    path.join(getDataDir(), 'khata.db');

  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance as unknown as DatabaseSync;
  }

  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors on reset
    }
  }

  if (targetPath !== ':memory:') {
    const parentDir = path.dirname(targetPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
  }

  const rawTursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
  const tursoUrl = rawTursoUrl;
  const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();
  const useTurso = targetPath !== ':memory:' && Boolean(tursoUrl) && Boolean(tursoToken);

  let db: LibsqlInstance;
  if (useTurso) {
    try {
      db = new (Database as unknown as new (path: string, opts: Record<string, unknown>) => LibsqlInstance)(
        targetPath,
        {
          syncUrl: tursoUrl,
          authToken: tursoToken,
          tls: true,
          tls: true,
        },
      );
      db.sync?.();
      console.log('Connected to Turso cloud SQLite replica.');
    } catch (err) {
      console.error('Turso init failed, falling back to local SQLite:', err);
      db = new Database(targetPath) as LibsqlInstance;
      db.exec('PRAGMA journal_mode = WAL;');
      db.exec('PRAGMA synchronous = NORMAL;');
    }
  } else {
    db = new Database(targetPath) as LibsqlInstance;
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }

  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');
  dbInstance = db;
  currentDbPath = targetPath;
  return db as unknown as DatabaseSync;
}

export function runMigrations(db: DatabaseSync = getDb()): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const migrationsDir = path.resolve(process.cwd(), 'src/db/migrations');
  if (!fs.existsSync(migrationsDir)) return;

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const checkStmt = db.prepare('SELECT name FROM _migrations WHERE name = ?');
  const markStmt = db.prepare(
    'INSERT INTO _migrations (name, applied_at) VALUES (?, ?)',
  );

  for (const file of files) {
    const already = checkStmt.get(file) as { name: string } | undefined;
    if (already) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(sql);
      markStmt.run(file, new Date().toISOString());
      db.exec('COMMIT;');
      syncTurso(db);
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    syncTurso(db);
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function resetDbForTests(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore
    }
    dbInstance = null;
    currentDbPath = null;
  }
}
