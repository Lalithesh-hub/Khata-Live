import { getDb, runMigrations } from './database.ts';

const db = getDb();
runMigrations(db);
console.log('Migrations applied successfully.');
