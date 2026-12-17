import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import {
  findUserByEmail, findUserById, hashPassword, setUserPassword, type UserRecord,
} from '@/lib/server/authHelper';

// Keep these values and the token format in sync with modules/auth/password_reset.py.
const EMAIL_WINDOW = 300;
const RESET_TTL = 1800;
const TOKEN_RE = /^([1-9][0-9]{0,15})\.([0-9]{1,12})\.([a-f0-9]{64})$/;
const INVALID_LINK = 'This reset link is invalid or expired. Request a new link.';

function signature(secret: string, user: UserRecord, expiresAt: number): Buffer {
  return createHmac('sha256', `password-reset:${secret}`)
    .update(`${user.id}.${expiresAt}.${user.password_hash}`)
    .digest();
}

function publicOrigin(): string | null {
  try {
    const url = new URL(process.env.LABNINJA_PUBLIC_URL ?? '');
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null;
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export async function handleForgotPassword(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  if (typeof body?.email !== 'string' || body.email.length > 254) {
    return Response.json({ detail: 'Enter a valid email address.' }, { status: 422 });
  }
  const apiKey = process.env.LABNINJA_RESEND_API_KEY;
  const sender = process.env.LABNINJA_PASSWORD_RESET_FROM;
  const secret = process.env.LABNINJA_JWT_SECRET;
  const origin = publicOrigin();
  if (!apiKey || !sender || !secret || !origin) {
    return Response.json(
      { detail: 'Password reset email is unavailable. Please contact an administrator.' }, { status: 503 }
    );
  }

  const user = findUserByEmail(body.email);
  if (user) {
    const expiresAt = Math.floor(Date.now() / 1000 / EMAIL_WINDOW) * EMAIL_WINDOW + RESET_TTL;
    const token = `${user.id}.${expiresAt}.${signature(secret, user, expiresAt).toString('hex')}`;
    const key = createHash('sha256').update(token).digest('hex');
    const link = `${origin}/login/recover#token=${token}`;
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `password-reset/${key}`,
        },
        body: JSON.stringify({
          from: sender,
          to: [user.email],
          subject: 'Reset your LabNinja password',
          text: `Reset your LabNinja password using this link:\n\n${link}\n\n` +
            "It expires within 30 minutes. If you didn't request a reset, you can ignore this email.",
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) console.warn('Password reset email delivery failed (%s)', response.status);
    } catch {
      console.warn('Password reset email delivery failed');
    }
  }
  return Response.json({ ok: true }, { status: 202 });
}

export async function handleResetPassword(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null);
  const password = body?.password;
  if (typeof password !== 'string' || Array.from(password).length < 8 || Buffer.byteLength(password) > 72) {
    return Response.json(
      { detail: 'Use at least 8 characters and at most 72 bytes for your password.' }, { status: 422 }
    );
  }
  const secret = process.env.LABNINJA_JWT_SECRET;
  const parts = typeof body.token === 'string' && body.token.length <= 100 ? TOKEN_RE.exec(body.token) : null;
  const userId = Number(parts?.[1]);
  const expiresAt = Number(parts?.[2]);
  const user = secret && parts && Number.isSafeInteger(userId) && Date.now() / 1000 < expiresAt
    ? findUserById(userId)
    : null;
  if (!secret || !parts || !user || !timingSafeEqual(Buffer.from(parts[3], 'hex'), signature(secret, user, expiresAt))) {
    return Response.json({ detail: INVALID_LINK }, { status: 400 });
  }
  if (!setUserPassword(user.id, hashPassword(password), { previousHash: user.password_hash, expiresAt })) {
    return Response.json({ detail: INVALID_LINK }, { status: 400 });
  }
  return Response.json({ ok: true });
}
