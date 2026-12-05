import { callAIText } from '../ai';

import { aiSettings, parseJson, userIdOrAuthError, withTodoDb } from '../todo/_shared';
import { withNeonRead, withNeonSync } from '@/lib/server/neonSync';

const schema = `
  CREATE TABLE IF NOT EXISTS leadership_records (
    user_id INTEGER NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
    data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, kind, id)
  )
`;

export const listLeadershipRecords = withNeonRead(async (request: Request) => {
  const user = userIdOrAuthError(request);
  if (user instanceof Response) return user;
  return withTodoDb((db) => {
    db.exec(schema);
    const rows = db.all(
      'SELECT kind, id, data, updated_at FROM leadership_records WHERE user_id = ? ORDER BY updated_at DESC',
      user
    );
    return Response.json(
      rows.map((row) => ({
        kind: row.kind,
        id: row.id,
        data: parseJson(row.data, {}),
        updatedAt: row.updated_at,
      }))
    );
  });
});

export const saveLeadershipRecord = withNeonSync(async (request: Request) => {
  const user = userIdOrAuthError(request);
  if (user instanceof Response) return user;
  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.id !== 'string' ||
    !/^[a-zA-Z0-9-]{1,100}$/.test(body.id) ||
    !['lesson', 'scenario', 'journal', 'assessment', 'reading'].includes(body.kind) ||
    !body.data ||
    typeof body.data !== 'object' ||
    Array.isArray(body.data)
  ) {
    return Response.json({ detail: 'Invalid Leadership Lab entry.' }, { status: 422 });
  }
  const payload = JSON.stringify(body.data);
  if (payload.length > 40000)
    return Response.json({ detail: 'This entry is too long.' }, { status: 422 });
  return withTodoDb((db) => {
    db.exec(schema);
    const updatedAt = new Date().toISOString();
    db.run(
      `INSERT INTO leadership_records VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
      user,
      body.kind,
      body.id,
      payload,
      updatedAt
    );
    return Response.json({ kind: body.kind, id: body.id, data: body.data, updatedAt });
  });
});

export async function coachLeadershipResponse(request: Request) {
  const user = userIdOrAuthError(request);
  if (user instanceof Response) return user;
  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.prompt !== 'string' ||
    !body.prompt.trim() ||
    body.prompt.length > 24000
  ) {
    return Response.json({ detail: 'Invalid coaching request.' }, { status: 422 });
  }
  try {
    const message = await callAIText(body.prompt, aiSettings(body), 25_000, 1400);
    if (message.trim()) return Response.json({ message });
  } catch {
    // Provider configuration and response errors are handled by the coaching guide.
  }
  return Response.json({ detail: 'AI coaching is unavailable.' }, { status: 502 });
}
