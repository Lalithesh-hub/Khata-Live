import Database from 'libsql';
import fs from 'node:fs';
import path from 'node:path';

const testPath = path.resolve('./data/khata-migration-test.db');

if (fs.existsSync(testPath)) {
  fs.unlinkSync(testPath);
}

const db = new Database(testPath);

try {
  const migrationDir = path.resolve('./src/db/migrations');

  const files = fs.readdirSync(migrationDir)
    .filter(file => file.endsWith('.sql'))
    .sort();

  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  for (const file of files) {
    const sql = fs.readFileSync(
      path.join(migrationDir, file),
      'utf8'
    );

    db.exec('BEGIN IMMEDIATE');

    try {
      db.exec(sql);
      db.prepare(
        'INSERT INTO _migrations (name, applied_at) VALUES (?, ?)'
      ).run(file, new Date().toISOString());

      db.exec('COMMIT');
      console.log('Migration successful:', file);
    } catch (error) {
      if (db.inTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }

  const tables = db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table'
    ORDER BY name
  `).all();

  console.log('\nAll migrations completed.');
  console.log('Tables created:', tables.length);
  console.log(tables);
} catch (error) {
  console.error('\nMigration test failed:', error);
  process.exitCode = 1;
} finally {
  db.close();
}
