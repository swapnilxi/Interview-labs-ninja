import { apiFetch, parseApiError } from '@/lib/http/apiClient';

export type VoiceProvider = 'deepgram';

// Only a non-secret feature flag reaches the browser -- the real Deepgram key lives
// server-side only (DEEPGRAM_API_KEY, no NEXT_PUBLIC_ prefix) inside the generic
// /api/voice/stt and /api/voice/tts proxy routes, so it can never be extracted from
// the JS bundle.
export const isDeepgramEnabled = () =>
  process.env.NEXT_PUBLIC_DEEPGRAM_ENABLED === 'true' ||
  (typeof window !== 'undefined' && window.localStorage.getItem('deepgram_enabled') === 'true');

/** `language` 'hi' transcribes Hindi; left out (or 'en') is English, as before. */
export async function deepgramSTT(
  audioBlob: Blob,
  language?: 'en' | 'hi',
  provider?: VoiceProvider
): Promise<string> {
  const query = new URLSearchParams();
  if (language) query.set('language', language);
  if (provider) query.set('provider', provider);
  const res = await apiFetch(`/api/voice/stt${query.size ? `?${query}` : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': audioBlob.type },
    body: audioBlob,
  });
  if (!res.ok) throw new Error(provider ? await parseApiError(res) : 'Deepgram STT failed');
  const data = await res.json();
  return data.text || '';
}

export async function deepgramTTS(text: string, provider?: VoiceProvider): Promise<Blob> {
  const res = await apiFetch(`/api/voice/tts${provider ? `?provider=${provider}` : ''}`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(provider ? await parseApiError(res) : 'Deepgram TTS failed');
  return await res.blob();
}
