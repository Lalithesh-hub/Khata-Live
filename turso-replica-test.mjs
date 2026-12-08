import 'dotenv/config';
import Database from 'libsql';
import path from 'node:path';

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !authToken) {
  throw new Error('Turso credentials missing');
}

const db = new Database(
  path.resolve('./data/turso-replica-test.db'),
  { syncUrl: url, authToken }
);

try {
  db.sync();

  console.log('Replica sync successful');

  const tables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
  ).all();

  console.log('Tables:', tables);
} catch (error) {
  console.error('Replica test failed:', error);
  process.exitCode = 1;
} finally {
  db.close();
}
