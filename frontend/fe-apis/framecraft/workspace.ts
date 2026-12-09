import { Client } from '@neondatabase/serverless';
import { resolve } from 'node:path';
import { createWorkspace, openWorkspace } from '@/modules/video-generator-framecraft/server/workspace.js';

const tables = {
  brands: 'id text NOT NULL, PRIMARY KEY (account, id)',
  versions: 'brand text NOT NULL, version integer NOT NULL, PRIMARY KEY (account, brand, version)',
  assets: 'id text NOT NULL, brand text NOT NULL, bytes bytea NOT NULL, PRIMARY KEY (account, id)',
  projects: 'id text NOT NULL, brand text NOT NULL, PRIMARY KEY (account, id)',
  styles: 'id text NOT NULL, PRIMARY KEY (account, id)',
  settings: 'name text NOT NULL, PRIMARY KEY (account, name)',
  feedback: 'brand text NOT NULL',
  stock_cache: 'key text NOT NULL, expires bigint NOT NULL, PRIMARY KEY (account, key)',
};

function relation(table: string) {
  if (!Object.hasOwn(tables, table)) throw new Error('Unknown workspace table.');
  return 'framecraft_' + table;
}

const schema = Object.entries(tables).map(([table, columns]) =>
  `CREATE TABLE IF NOT EXISTS ${relation(table)} (
    account integer NOT NULL, rowid bigint GENERATED ALWAYS AS IDENTITY, data jsonb NOT NULL, ${columns}
  );`
).concat([
  'CREATE INDEX IF NOT EXISTS framecraft_assets_brand ON framecraft_assets (account, brand);',
  'CREATE INDEX IF NOT EXISTS framecraft_projects_brand ON framecraft_projects (account, brand, rowid DESC);',
  'CREATE INDEX IF NOT EXISTS framecraft_feedback_brand ON framecraft_feedback (account, brand, rowid DESC);',
]).join('\n');

let schemaReady: Promise<void> | undefined;

export function accountWorkspace(account: number) {
  const databaseUrl = (process.env.NEON_DATABASE_URL || process.env.DATABASE_URL);
  if (!databaseUrl) {
    if (process.env.VERCEL) return undefined;
    return openWorkspace(resolve(process.env.LABNINJA_DB_DIR || '../backend/data', 'framecraft', String(account)));
  }

  let connection: Promise<Client> | undefined;
  async function connect() {
    const client = new Client(databaseUrl);
    try {
      await client.connect();
      schemaReady ??= (async () => {
        // Serialize initialization across serverless instances sharing this database.
        await client.query('BEGIN');
        try {
          await client.query('SELECT pg_advisory_xact_lock(1718772589, 0)');
          await client.query(schema);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      })().catch(error => {
        schemaReady = undefined;
        throw error;
      });
      await schemaReady;
      return client;
    } catch (error) {
      await client.end();
      throw error;
    }
  }
  async function query(sql: string, params: unknown[] = []) {
    try {
      const client = await (connection ??= connect());
      return await client.query(sql, params);
    } catch (error) {
      console.error('Framecraft database operation failed:', error instanceof Error ? error.name : 'Unknown error');
      throw new Error('Brand Factory storage is temporarily unavailable.');
    }
  }

  return createWorkspace({
    async select(table: string, where: Record<string, unknown> = {}, { columns = 'data', order = '', limit }: {
      columns?: string;
      order?: string;
      limit?: number;
    } = {}) {
      const entries = Object.entries(where);
      const predicates = entries.map(([name], index) => ` AND ${name}=$${index + 2}`).join('');
      const result = await query(
        `SELECT ${columns} FROM ${relation(table)} WHERE account=$1${predicates}` +
        (order ? ` ORDER BY ${order}` : '') + (limit ? ` LIMIT ${limit}` : ''),
        [account, ...entries.map(([, value]) => value)],
      );
      return result.rows;
    },
    async insert(table: string, record: Record<string, unknown>, conflict: string[] = []) {
      const keys = Object.keys(record);
      const args = keys.map((_, index) => `$${index + 2}`).join(',');
      const updates = keys.filter(key => !conflict.includes(key)).map(key => `${key}=excluded.${key}`);
      const upsert = conflict.length ? ` ON CONFLICT (account,${conflict.join(',')}) DO UPDATE SET ${updates.join(',')}` : '';
      await query(
        `INSERT INTO ${relation(table)} (account,${keys.join(',')}) VALUES ($1,${args})${upsert}`,
        [account, ...Object.values(record)],
      );
    },
    async copyAsset(source: string, { id, brand, data }: { id: string; brand: string; data: string }) {
      await query(
        'INSERT INTO framecraft_assets (account,id,brand,data,bytes) ' +
        'SELECT account,$2,$3,$4::jsonb,bytes FROM framecraft_assets WHERE account=$1 AND id=$5',
        [account, id, brand, data, source],
      );
    },
    async purgeStock(now: number) {
      await query('DELETE FROM framecraft_stock_cache WHERE account=$1 AND expires<=$2', [account, now]);
    },
    async transaction<T>(action: () => Promise<T>): Promise<T> {
      await query('BEGIN');
      try {
        await query('SELECT pg_advisory_xact_lock(1718772589, $1::integer)', [account]);
        const result = await action();
        await query('COMMIT');
        return result;
      } catch (error) {
        await query('ROLLBACK');
        throw error;
      }
    },
    async close() {
      if (!connection) return;
      const client = await connection.catch(() => undefined);
      await client?.end();
    },
  });
}
