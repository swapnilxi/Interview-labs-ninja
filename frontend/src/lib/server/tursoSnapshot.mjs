import { createClient } from '@libsql/client/web';
import { randomUUID } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

const SCHEMA = `CREATE TABLE IF NOT EXISTS labninja_snapshots (
  db_name TEXT PRIMARY KEY,
  data BLOB NOT NULL,
  version TEXT NOT NULL,
  updated_by TEXT NOT NULL
)`;

export function createTursoClient(databaseUrl = process.env.TURSO_DATABASE_URL, authToken = process.env.TURSO_AUTH_TOKEN) {
  if (!databaseUrl || !authToken) throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN together.');
  const url = new URL(databaseUrl.replace(/^libsql:\/\//, 'https://'));
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    url.username || url.password || url.search || url.hash || url.pathname !== '/'
  ) throw new Error('TURSO_DATABASE_URL must be a database origin.');
  return createClient({
    url: url.origin,
    authToken,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      // Next's fetch wrapper rebuilds the request. Send bytes so it can forward the body.
      return fetch(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body ? await request.arrayBuffer() : undefined,
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
    },
  });
}

/** @param {import('@libsql/client').Client} client */
export function createTursoSnapshotStore(client) {
  /** @type {Promise<unknown> | undefined} */
  let ready;

  /** @param {string} sql @param {import('@libsql/client').InValue[]} args */
  async function execute(sql, args) {
    ready ??= client.execute(SCHEMA).catch((error) => {
      ready = undefined;
      throw error;
    });
    await ready;
    return client.execute({ sql, args });
  }

  return {
    /** @param {string} dbName */
    async version(dbName) {
      const { rows } = await execute('SELECT version FROM labninja_snapshots WHERE db_name = ?', [dbName]);
      return rows.length ? String(rows[0].version) : null;
    },
    /** @param {string} dbName */
    async fetch(dbName) {
      const { rows } = await execute('SELECT data, version FROM labninja_snapshots WHERE db_name = ?', [dbName]);
      if (!rows.length) return null;
      return { data: gunzipSync(/** @type {ArrayBuffer} */ (rows[0].data)), v: String(rows[0].version) };
    },
    /** @param {string} dbName @param {Buffer} data @param {string | null} base @param {string} by */
    async put(dbName, data, base, by) {
      const version = randomUUID();
      const compressed = gzipSync(data);
      const result = base === null
        ? await execute(
          'INSERT INTO labninja_snapshots (db_name, data, version, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT (db_name) DO NOTHING',
          [dbName, compressed, version, by]
        )
        : await execute(
          'UPDATE labninja_snapshots SET data = ?, version = ?, updated_by = ? WHERE db_name = ? AND version = ?',
          [compressed, version, by, dbName, base]
        );
      return result.rowsAffected === 1 ? version : null;
    },
    /** @param {string} dbName @param {Buffer} data @param {string} by */
    async forcePut(dbName, data, by) {
      const version = randomUUID();
      await execute(
        `INSERT INTO labninja_snapshots (db_name, data, version, updated_by) VALUES (?, ?, ?, ?)
         ON CONFLICT (db_name) DO UPDATE SET data = excluded.data, version = excluded.version, updated_by = excluded.updated_by`,
        [dbName, gzipSync(data), version, by]
      );
      return version;
    },
  };
}
