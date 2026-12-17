// Framecraft (Video Generator) in nextjs-api mode: /api/framecraft.
// Twin: backend/modules/framecraft/router.py (same actions, texts and status codes). Change both.
import { resolve } from 'node:path';
import { getUserFromAuthHeader, publicUser, signingSecret } from '@/lib/server/authHelper';
import { createReferenceLibrary } from './server/references.js';
import { handleStudioRequest } from './server/studio.js';
import { accountWorkspace } from './workspace';

const EDITOR_ROLES = new Set(['editor', 'instructor', 'admin', 'superadmin']);

// Reference videos live on this server's disk: fe-apis/framecraft/reference/<folder>/<video> (gitignored),
// or FRAMECRAFT_REFERENCE_DIR. Off on Vercel, which has no lasting disk.
let library: ReturnType<typeof createReferenceLibrary> | undefined;
function referenceLibrary() {
  if (process.env.VERCEL) return undefined;
  const root = process.env.FRAMECRAFT_REFERENCE_DIR
    ? resolve(process.env.FRAMECRAFT_REFERENCE_DIR)
    : resolve(process.cwd(), 'fe-apis/framecraft/reference');
  return (library ??= createReferenceLibrary(root, { secret: signingSecret('framecraft-reference') }));
}

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function handleFramecraft(request: Request) {
  const url = new URL(request.url);
  const references = referenceLibrary();

  // A <video> element cannot send the Bearer token, so previews carry the signed token from the list instead.
  if (['GET', 'HEAD'].includes(request.method) && url.searchParams.has('reference')) {
    if (!references) return new Response(null, { status: 404 });
    return references.response(request, url.searchParams.get('reference'), url.searchParams.get('token'));
  }

  const user = getUserFromAuthHeader(request.headers.get('authorization'));
  if (!user) {
    return Response.json({ error: 'Log in to use Framecraft.' }, { status: 401 });
  }
  if (publicUser(user).status !== 'approved') {
    return Response.json({ error: 'An approved account is required to use Framecraft.' }, { status: 403 });
  }
  const canEditReferences = EDITOR_ROLES.has(user.role);

  if (request.method === 'POST' && url.searchParams.get('upload') === 'reference') {
    if (!references) return json(403, { error: 'The reference folder is unavailable.' });
    if (!canEditReferences) return json(403, { error: 'Only editors can change the reference folders.' });
    if (!request.body) return json(400, { error: 'Choose a reference video to upload.' });
    try {
      const video = await references.upload(request.body, {
        folder: url.searchParams.get('folder'),
        name: url.searchParams.get('name'),
        length: request.headers.get('content-length'),
      });
      return json(200, video);
    } catch (error) {
      return json(400, { error: error instanceof Error ? error.message : 'The reference video could not be saved.' });
    }
  }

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
      references,
      canEditReferences,
    });
  } catch (error) {
    console.error('Framecraft workspace request failed:', error instanceof Error ? error.name : 'Unknown error');
    return Response.json({ error: 'Brand Factory storage is temporarily unavailable.' }, { status: 503 });
  } finally {
    await workspace?.close().catch(() => { });
  }
}
