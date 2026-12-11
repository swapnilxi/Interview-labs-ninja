/**
 * fe-apis/auth/signup.ts
 *
 * Business logic for POST /api/auth/signup.
 * Creates a new user account (email uniqueness check, bcrypt hash, JWT).
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  findUserByEmail,
  createUser,
  hashPassword,
  createAccessToken,
  publicUser,
} from '../_shared/db';

export async function handleSignup(req: NextRequest): Promise<NextResponse> {
  try {
    const body = await req.json();
    const { email, password, display_name } = body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return NextResponse.json(
        { detail: 'Email and password are required' },
        { status: 400 }
      );
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      return NextResponse.json({ detail: 'Invalid email address' }, { status: 422 });
    }
    if (password.length < 8 || Buffer.byteLength(password) > 72) {
      return NextResponse.json({ detail: 'Use at least 8 characters and at most 72 bytes for your password.' }, { status: 422 });
    }

    const existing = findUserByEmail(email);
    if (existing) {
      return NextResponse.json(
        { detail: 'An account with this email already exists' },
        { status: 400 }
      );
    }

    const pwdHash = hashPassword(password);
    const user = createUser(email, pwdHash, typeof display_name === 'string' ? display_name : null);

    if (!user) {
      return NextResponse.json(
        { detail: 'Failed to create user account' },
        { status: 500 }
      );
    }

    const token = createAccessToken(user.id, user.email, user.session_version);

    return NextResponse.json({
      access_token: token,
      token_type: 'bearer',
      user: publicUser(user),
    });
  } catch (err) {
    console.error('[fe-api/auth/signup] Unexpected error:', err);
    return NextResponse.json({ detail: 'Internal server error' }, { status: 500 });
  }
}
