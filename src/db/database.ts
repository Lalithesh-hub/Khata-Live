import Database from 'libsql';
import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const LINUX_CA_BUNDLE = '/etc/ssl/certs/ca-certificates.crt';

export function configureLibsqlCertificateBundle(
  env: NodeJS.ProcessEnv = process.env,
  fileExists: (filePath: string) => boolean = fs.existsSync,
): void {
  if (!env.SSL_CERT_FILE && fileExists(LINUX_CA_BUNDLE)) {
    env.SSL_CERT_FILE = LINUX_CA_BUNDLE;
  }
}

// Rustls/libsql needs the system CA bundle path explicitly in Linux containers.
configureLibsqlCertificateBundle();

type LibsqlInstance = InstanceType<typeof Database>;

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

/**
 * Direct remote Turso connections do not require manual synchronization.
 * Kept as a no-op for backward compatibility.
 */
export function syncTurso(_db?: unknown): void {
  // Remote Turso writes are sent directly to the cloud database.
}

export function getDb(overridePath?: string): DatabaseSync {
  const rawTursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
  const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

  const hasUrl = Boolean(rawTursoUrl);
  const hasToken = Boolean(tursoToken);

  if (hasUrl !== hasToken) {
    throw new Error(
      'Turso configuration incomplete. Both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required.'
    );
  }

  const useTurso = hasUrl && hasToken;

  if (process.env.NODE_ENV === 'production' && !useTurso) {
    throw new Error(
      'Production requires TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. Refusing local database fallback.'
    );
  }

  const targetPath = useTurso
    ? `turso:${rawTursoUrl}`
    : (
        overridePath ||
        process.env.KHATA_DB_PATH ||
        path.join(getDataDir(), 'khata.db')
      );

  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance as unknown as DatabaseSync;
  }

  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // Ignore errors while replacing a connection.
    }
  }

  let db: LibsqlInstance;

    if (useTurso) {
    if (
      !/^libsql:\/\//i.test(rawTursoUrl) &&
      !/^https:\/\//i.test(rawTursoUrl)
    ) {
      throw new Error('Invalid TURSO_DATABASE_URL protocol.');
    }

    const remoteOptions = {
      authToken: tursoToken,
    } as unknown as ConstructorParameters<typeof Database>[1];

    db = new Database(rawTursoUrl, remoteOptions);

    console.log('Connected directly to Turso cloud database.');
  } else {
    const localPath = targetPath;

    if (localPath !== ':memory:') {
      const parentDir = path.dirname(localPath);

      if (!fs.existsSync(parentDir)) {
        fs.mkdirSync(parentDir, { recursive: true });
      }
    }

    db = new Database(localPath);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA foreign_keys = ON;');

    console.log('Connected to local SQLite database.');
  }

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

  const checkStmt = db.prepare(
    'SELECT name FROM _migrations WHERE name = ?'
  );

  for (const file of files) {
    const already = checkStmt.get(file) as { name: string } | undefined;

    if (already) continue;

    const sql = fs.readFileSync(
      path.join(migrationsDir, file),
      'utf8'
    );

    // Send the whole migration as one batch. On remote Turso, running the
    // prepared INSERT between BEGIN and COMMIT loses the transaction.
    const name = file.replace(/'/g, "''");
    const appliedAt = new Date().toISOString();

    try {
      db.exec(
        `BEGIN IMMEDIATE;\n${sql}\n;\nINSERT INTO _migrations (name, applied_at) VALUES ('${name}', '${appliedAt}');\nCOMMIT;`
      );
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors so the original migration error is preserved.
      }

      throw err;
    }
  }
}

export function withTransaction<T>(
  db: DatabaseSync,
  fn: () => T
): T {
  db.exec('BEGIN IMMEDIATE;');

  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors.
    }

    throw err;
  }
}

export function resetDbForTests(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // Ignore close errors.
    }

    dbInstance = null;
    currentDbPath = null;
  }
}