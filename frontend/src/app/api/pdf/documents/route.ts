import { handleListDocuments } from 'fe-apis/pdf';
import { userIdOrAuthError } from 'fe-apis/todo/_shared';
import { withNeonRead } from '@/lib/server/neonSync';

// Login required, like FastAPI's /api/pdf router. Lists the caller's own documents and the old unowned ones.
async function GETImpl(request: Request) {
  const auth = userIdOrAuthError(request);
  if (auth instanceof Response) return auth;
  return handleListDocuments(auth);
}

export const GET = withNeonRead(GETImpl);
