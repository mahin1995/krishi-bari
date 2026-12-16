import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { db } from '@/lib/db';
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession } from './session-token';

export async function startSession(admin: { id: number; email: string }): Promise<void> {
  const token = await signSession({ sub: admin.id, email: admin.email, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/admin',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, '', { path: '/admin', maxAge: 0 });
}

/**
 * Every admin page and Server Action calls this. proxy.ts already blocks
 * unauthenticated requests, but Server Actions must not rely on that alone.
 * The DB lookup means a deleted admin loses access immediately.
 */
export const requireAdmin = cache(async (): Promise<{ id: number; email: string }> => {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) redirect('/admin/login');
  const [admin] = await db.query<{ id: number; email: string }>('SELECT id, email FROM admin_users WHERE id = $1', [session.sub]);
  if (!admin) redirect('/admin/login');
  return admin;
});
