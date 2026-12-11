/**
 * fe-apis/health/health.ts
 *
 * Business logic for GET /api/health.
 * Returns DB availability and environment metadata for liveness probes.
 */

import { NextResponse } from 'next/server';
import { getDbPath } from '../_shared/db';
import { tursoSyncEnabled } from '@/lib/server/neonSync';

export function handleHealth(): NextResponse {
  const dbPath = getDbPath();
  const syncBackend = tursoSyncEnabled()
    ? 'turso'
    : (process.env.NEON_DATABASE_URL || process.env.DATABASE_URL)
      ? 'neon'
      : 'local';
  return NextResponse.json({
    status: 'ok',
    environment: 'nextjs-api',
    db_available: !!dbPath,
    db_path: dbPath || null,
    sync_backend: syncBackend,
    timestamp: new Date().toISOString(),
  });
}
