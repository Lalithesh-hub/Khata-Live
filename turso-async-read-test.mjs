import 'dotenv/config';
import { createClient } from '@libsql/client';

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !authToken) {
  throw new Error('Turso credentials missing.');
}

const client = createClient({ url, authToken });
let tx;
let completed = false;

try {
  tx = await client.transaction('read');

  const result = await tx.execute('SELECT 1 AS ok');

  console.log('Read transaction result:', result.rows);

  await tx.rollback();
  completed = true;

  console.log('Read transaction rollback successful.');
} finally {
  if (tx && !completed) {
    try {
      await tx.rollback();
    } catch {
      // Preserve the original error.
    }
  }

  tx?.close();
  client.close();
}
