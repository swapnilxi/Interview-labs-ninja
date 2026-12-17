import { readFileSync, existsSync } from 'node:fs';
import { createTursoClient, createTursoSnapshotStore } from '../src/lib/server/tursoSnapshot.mjs';

const [dbName, file] = process.argv.slice(2);

try {
  if (!['lab_ninja', 'career_studio'].includes(dbName) || !file) {
    throw new Error('Usage: node scripts/seed-turso.mjs <lab_ninja|career_studio> <sqlite-snapshot-file>');
  }
  if (existsSync(`${file}-wal`)) {
    throw new Error('Use a standalone SQLite backup instead of a file with a write-ahead log.');
  }
  const data = readFileSync(file);
  if (data.subarray(0, 16).toString() !== 'SQLite format 3\0') {
    throw new Error('The source is not a SQLite database file.');
  }
  const client = createTursoClient();
  try {
    const store = createTursoSnapshotStore(client);
    const version = await store.put(dbName, data, null, 'initial-seed');
    if (!version) throw new Error(`Turso already has a snapshot for ${dbName}.`);
    console.log(`Initialized ${dbName} in Turso.`);
  } finally {
    client.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not initialize Turso.');
  process.exitCode = 1;
}
