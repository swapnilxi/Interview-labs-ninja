import { NextRequest, NextResponse } from 'next/server';
import { getUserFromAuthHeader } from '@/lib/server/authHelper';
import { withNeonRead } from '@/lib/server/neonSync';
import { synthesizeSpeech, getTtsContentType } from 'fe-apis/voice';

/**
 * Generic text-to-speech proxy: any authenticated module can synthesize speech
 * without knowing about Deepgram directly. Proxies server-side so
 * DEEPGRAM_API_KEY never reaches the browser. Returns raw audio bytes for the
 * client to play directly.
 */
export const POST = withNeonRead(async (req: NextRequest) => {
  try {
    const user = getUserFromAuthHeader(req.headers.get('authorization'));
    if (!user) {
      return NextResponse.json({ detail: 'Log in to use this feature.' }, { status: 401 });
    }

    const { text } = await req.json();
    if (!text) {
      return NextResponse.json({ detail: 'text is required' }, { status: 400 });
    }

    const provider = new URL(req.url).searchParams.get('provider');
    const audioBuffer = await synthesizeSpeech(text, provider);
    return new NextResponse(audioBuffer, {
      status: 200,
      headers: { 'Content-Type': getTtsContentType(provider) },
    });
  } catch (err: any) {
    return NextResponse.json(
      { detail: err.message || 'Failed to synthesize speech' },
      { status: 500 }
    );
  }
});
