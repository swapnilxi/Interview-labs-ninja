import { handleReaderAi } from 'fe-apis/pdf';
import { userIdOrAuthError } from 'fe-apis/todo/_shared';
import { withNeonRead } from '@/lib/server/neonSync';

// Swipe Reader AI (assist, workbook outline / section / explain). Login required, like FastAPI's /api/pdf router.
// Nothing is stored; the login check reads the user, hence withNeonRead.
export const maxDuration = 300;

async function POSTImpl(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const auth = userIdOrAuthError(request);
  if (auth instanceof Response) return auth;
  const { path } = await params;
  return handleReaderAi(request, path.join('/'));
}

export const POST = withNeonRead(POSTImpl);
