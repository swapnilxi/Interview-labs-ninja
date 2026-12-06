import { handleImportDocument } from 'fe-apis/pdf';
import { userIdOrAuthError } from 'fe-apis/todo/_shared';
import { withNeonSync } from '@/lib/server/neonSync';

// Keep a document the browser already read in the caller's cloud library. Login required.
async function POSTImpl(request: Request) {
  const auth = userIdOrAuthError(request);
  if (auth instanceof Response) return auth;
  return handleImportDocument(request, auth);
}

export const POST = withNeonSync(POSTImpl);
