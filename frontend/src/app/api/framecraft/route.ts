import { getUserFromAuthHeader, publicUser } from '@/lib/server/authHelper';
import { handleStudioRequest } from '../../../../framecraft/server/studio.js';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const user = getUserFromAuthHeader(request.headers.get('authorization'));
  if (!user) {
    return Response.json({ error: 'Log in to use Framecraft.' }, { status: 401 });
  }

  if (publicUser(user).status !== 'approved') {
    return Response.json({ error: 'An approved account is required to use Framecraft.' }, { status: 403 });
  }

  return handleStudioRequest(request);
}
