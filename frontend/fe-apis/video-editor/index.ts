import { getUserFromAuthHeader, publicUser } from '@/lib/server/authHelper';
import { handleStudioRequest } from '@/modules/video-generator-framecraft/server/studio.js';
import { accountWorkspace } from './workspace';

export async function handleFramecraft(request: Request) {
  const user = getUserFromAuthHeader(request.headers.get('authorization'));
  if (!user) {
    return Response.json({ error: 'Log in to use Framecraft.' }, { status: 401 });
  }
  if (publicUser(user).status !== 'approved') {
    return Response.json({ error: 'An approved account is required to use Framecraft.' }, { status: 403 });
  }

  const url = new URL(request.url);
  const enabled = !process.env.VERCEL || Boolean((process.env.NEON_DATABASE_URL || process.env.DATABASE_URL));
  let workspace: ReturnType<typeof accountWorkspace>;
  const getWorkspace = () => workspace ??= accountWorkspace(user.id);
  try {
    if (request.method === 'GET') {
      const id = url.searchParams.get('asset');
      if (!enabled || !id || !/^[a-f0-9-]{36}$/i.test(id)) return new Response(null, { status: 404 });
      const asset = await getWorkspace()?.asset(id);
      if (!asset) return new Response(null, { status: 404 });
      return new Response(new Uint8Array(asset.bytes), {
        headers: {
          'Content-Type': asset.type,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    return await handleStudioRequest(request, {
      endpoint: '/api/framecraft',
      getWorkspace: enabled ? getWorkspace : undefined,
      brandOnly: true,
      maxSize: 4_300_000,
    });
  } catch (error) {
    console.error('Framecraft workspace request failed:', error instanceof Error ? error.name : 'Unknown error');
    return Response.json({ error: 'Brand Factory storage is temporarily unavailable.' }, { status: 503 });
  } finally {
    await workspace?.close().catch(() => { });
  }
}
