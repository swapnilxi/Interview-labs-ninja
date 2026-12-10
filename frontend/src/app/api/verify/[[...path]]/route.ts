import { handleVerify } from 'fe-apis/verify';
import { withNeonSync } from '@/lib/server/neonSync';

type Ctx = { params: Promise<{ path?: string[] }> };

const writeVerify = withNeonSync((req: Request, segments: string[]) => handleVerify(req, segments));

async function handle(req: Request, { params }: Ctx) {
  const { path = [] } = await params;
  return req.method === 'GET' ? handleVerify(req, path) : writeVerify(req, path);
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
