import { handleVerify } from 'fe-apis/verify';
import { withDurableVercelSnapshot, withNeonRead, withNeonSync } from '@/lib/server/neonSync';

type Ctx = { params: Promise<{ path?: string[] }> };

const readVerify = withNeonRead(handleVerify);
const writeVerify = withNeonSync(handleVerify);
const verify = withDurableVercelSnapshot(handleVerify, (req: Request, segments: string[]) =>
  req.method === 'GET' ? readVerify(req, segments) : writeVerify(req, segments)
);

async function handle(req: Request, { params }: Ctx) {
  const { path = [] } = await params;
  const response = await verify(req, path);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
