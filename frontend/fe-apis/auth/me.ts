/**
 * fe-apis/auth/me.ts
 *
 * Business logic for GET /api/auth/me.
 * Validates the Bearer token and returns the authenticated user's profile.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getUserFromAuthHeader, publicUser } from '../_shared/db';

export function handleMe(req: NextRequest): NextResponse {
  const authHeader = req.headers.get('authorization');
  const user = getUserFromAuthHeader(authHeader, { allowInactive: true });

  if (!user) {
    return NextResponse.json(
      { detail: 'Could not validate credentials' },
      { status: 401 }
    );
  }

  // Same shape as Python's _public_user (status + effective permissions included).
  return NextResponse.json(publicUser(user));
}
