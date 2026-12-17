import { NextResponse } from 'next/server';
import { aiDefaultInfo } from 'fe-apis/ai';
import { userIdOrAuthError } from 'fe-apis/todo/_shared';
import { withNeonRead } from '@/lib/server/neonSync';

/**
 * GET /api/config/ai-default (rewritten from /config/ai-default)
 *
 * Reports which provider/model this server uses when the client sends no model
 * (AI_PROVIDER / AI_MODEL). Provider/model names and credential presence only — never keys. Login required,
 * like FastAPI's /config router (the app is login-only).
 */

export const dynamic = 'force-dynamic';

export const GET = withNeonRead(async (req: Request) => {
  const auth = userIdOrAuthError(req);
  if (auth instanceof Response) return auth;
  return NextResponse.json(aiDefaultInfo());
});
