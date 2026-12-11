#!/usr/bin/env node
/**
 * Additive Neon -> SQLite merge sync.
 *
 * Downloads `sqlite_snapshots` (`lab_ninja`, `career_studio`, etc.) from Neon Postgres
 * and merges every table into `backend/data/<db>.sqlite3`:
 *   - Inserts rows that exist in Neon but not in local SQLite
 *   - Updates matching rows (by primary key)
 *   - NEVER deletes any local-only rows or local-only tables
 *
 * Usage:
 *   NEON_DATABASE_URL="postgres://..." node frontend/scripts/sync-neon-to-sqlite.mjs
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(REPO_ROOT, 'backend', 'data');

function loadEnvUrl() {
  for (const key of ['NEON_DATABASE_URL', 'DATABASE_URL']) {
    const val = process.env[key]?.trim();
    if (val && val !== '[SENSITIVE]') return val;
  }

  const envFiles = [
    path.join(REPO_ROOT, 'frontend', '.env.local'),
    path.join(REPO_ROOT, 'frontend', '.env'),
    path.join(REPO_ROOT, 'backend', '.env'),
    path.join(REPO_ROOT, '.env'),
  ];

  for (const file of envFiles) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*(?:NEON_DATABASE_URL|DATABASE_URL)\s*=\s*(.+)\s*$/);
      if (!m) continue;
      let val = m[1].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (val && val !== '[SENSITIVE]') return val;
    }
  }
  return null;
}

function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

/**
 * Merge all tables from `srcPath` (Neon snapshot) into `dstPath` (local SQLite).
 * Never deletes any rows or tables from `dstPath`.
 */
export function mergeSqliteAdditive(srcPath, dstPath) {
  if (!fs.existsSync(srcPath)) throw new Error(`Source DB not found: ${srcPath}`);
  if (!fs.existsSync(dstPath)) {
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    fs.copyFileSync(srcPath, dstPath);
    return { createdFromScratch: true, tables: {} };
  }

  const src = new DatabaseSync(srcPath, { readOnly: true });
  const dst = new DatabaseSync(dstPath);
  const summary = {};

  try {
    dst.exec('PRAGMA busy_timeout = 5000');
    dst.exec('PRAGMA foreign_keys = OFF');

    const srcTables = src
      .prepare(
        `SELECT name, sql FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         ORDER BY name`
      )
      .all();

    dst.exec('BEGIN IMMEDIATE');
    try {
      for (const tbl of srcTables) {
        const tableName = tbl.name;
        const qTable = quoteIdent(tableName);

        const exists = dst
          .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
          .get(tableName);

        if (!exists && tbl.sql) {
          dst.exec(tbl.sql);
        }

        const srcCols = src.prepare(`PRAGMA table_info(${qTable})`).all();
        const dstCols = dst.prepare(`PRAGMA table_info(${qTable})`).all();
        const dstColNames = new Set(dstCols.map((c) => c.name));

        const commonCols = srcCols.filter((c) => dstColNames.has(c.name)).map((c) => c.name);
        if (commonCols.length === 0) continue;

        const pkCols = dstCols
          .filter((c) => Number(c.pk) > 0)
          .sort((a, b) => Number(a.pk) - Number(b.pk))
          .map((c) => c.name);

        const colList = commonCols.map(quoteIdent).join(', ');
        const placeholders = commonCols.map(() => '?').join(', ');

        let upsertSql;
        const nonPkCols = commonCols.filter((c) => !pkCols.includes(c));

        if (pkCols.length > 0 && nonPkCols.length > 0) {
          const pkList = pkCols.map(quoteIdent).join(', ');
          const updateSet = nonPkCols.map((c) => `${quoteIdent(c)} = excluded.${quoteIdent(c)}`).join(', ');
          upsertSql = `INSERT INTO ${qTable} (${colList}) VALUES (${placeholders}) ON CONFLICT(${pkList}) DO UPDATE SET ${updateSet}`;
        } else {
          upsertSql = `INSERT OR IGNORE INTO ${qTable} (${colList}) VALUES (${placeholders})`;
        }

        let stmt;
        try {
          stmt = dst.prepare(upsertSql);
        } catch {
          stmt = dst.prepare(`INSERT OR IGNORE INTO ${qTable} (${colList}) VALUES (${placeholders})`);
        }

        const fallbackStmt = dst.prepare(`INSERT OR IGNORE INTO ${qTable} (${colList}) VALUES (${placeholders})`);
        const rows = src.prepare(`SELECT ${colList} FROM ${qTable}`).all();

        let upserted = 0;
        let skipped = 0;
        for (const row of rows) {
          const values = commonCols.map((c) => (row[c] === undefined ? null : row[c]));
          try {
            const res = stmt.run(...values);
            if (Number(res.changes) > 0) upserted += 1;
            else skipped += 1;
          } catch {
            // Secondary UNIQUE constraint collision (e.g. same email with different id): keep local row untouched
            try {
              const res2 = fallbackStmt.run(...values);
              if (Number(res2.changes) > 0) upserted += 1;
              else skipped += 1;
            } catch {
              skipped += 1;
            }
          }
        }

        const totalAfter = dst.prepare(`SELECT COUNT(*) AS c FROM ${qTable}`).get()?.c ?? 0;
        summary[tableName] = { neonRows: rows.length, upserted, skipped, localTotal: Number(totalAfter) };
      }

      dst.exec('COMMIT');
    } catch (err) {
      try {
        dst.exec('ROLLBACK');
      } catch {}
      throw err;
    }
  } finally {
    try { src.close(); } catch {}
    try { dst.close(); } catch {}
  }

  return { createdFromScratch: false, tables: summary };
}

async function main() {
  const neonUrl = loadEnvUrl();
  if (!neonUrl) {
    console.error(
      'Error: NEON_DATABASE_URL (or DATABASE_URL) is not set.\n' +
        'Run with:\n  NEON_DATABASE_URL="postgres://..." node frontend/scripts/sync-neon-to-sqlite.mjs'
    );
    process.exit(1);
  }

  const { Client } = require(path.join(REPO_ROOT, 'frontend', 'node_modules', '@neondatabase', 'serverless'));
  const client = new Client({ connectionString: neonUrl });
  await client.connect();

  try {
    const res = await client.query(
      'SELECT db_name, data, updated_at, updated_by FROM sqlite_snapshots ORDER BY db_name'
    );
    if (res.rows.length === 0) {
      console.log('No snapshots found in Neon sqlite_snapshots table.');
      return;
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupDir = path.join(DATA_DIR, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });

    for (const row of res.rows) {
      const dbName = row.db_name;
      const dstPath = path.join(DATA_DIR, `${dbName}.sqlite3`);
      const tmpSrc = path.join(os.tmpdir(), `neon_sync_${dbName}_${stamp}.sqlite3`);

      if (fs.existsSync(dstPath)) {
        const backupPath = path.join(backupDir, `${dbName}-${stamp}-pre-neon-merge.sqlite3`);
        fs.copyFileSync(dstPath, backupPath);
        console.log(`Backed up ${dbName}.sqlite3 -> ${path.relative(REPO_ROOT, backupPath)}`);
      }

      fs.writeFileSync(tmpSrc, row.data);
      try {
        console.log(`\nMerging Neon snapshot "${dbName}" (updated_at=${row.updated_at}, by=${row.updated_by}) -> ${path.relative(REPO_ROOT, dstPath)}...`);
        const result = mergeSqliteAdditive(tmpSrc, dstPath);
        if (result.createdFromScratch) {
          console.log(`  Created ${dbName}.sqlite3 from Neon snapshot.`);
        } else {
          for (const [table, stats] of Object.entries(result.tables)) {
            if (stats.neonRows > 0 || stats.localTotal > 0) {
              console.log(
                `  ${table}: neon=${stats.neonRows}, upserted=${stats.upserted}, skipped=${stats.skipped}, localTotal=${stats.localTotal}`
              );
            }
          }
        }
      } finally {
        try { fs.unlinkSync(tmpSrc); } catch {}
      }
    }

    console.log('\nDone! All Neon data merged additively into local SQLite (no local rows deleted).');
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[sync-neon-to-sqlite] Failed:', err);
    process.exit(1);
  });
}
