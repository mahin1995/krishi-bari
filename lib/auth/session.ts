import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { db } from '@/lib/db';
import type { Role } from './roles';
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession } from './session-token';

export interface AdminUser { id: number; username: string; name: string; role: Role }

export async function startSession(admin: { id: number; username: string }): Promise<void> {
  const token = await signSession({ sub: admin.id, username: admin.username, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS });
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
 * The DB lookup means a deactivated user or a changed role takes effect on
 * the next request, not when the 7-day cookie expires.
 */
export const requireAdmin = cache(async (): Promise<AdminUser> => {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) redirect('/admin/login');
  const [admin] = await db.query<AdminUser>(
    'SELECT id, username, name, role FROM admin_users WHERE id = $1 AND active', [session.sub],
  );
  if (!admin) redirect('/admin/login');
  return admin;
});

/** For pages: signed-in user with one of `roles`, otherwise the no-access page. */
export async function requireRole(roles: readonly Role[]): Promise<AdminUser> {
  const admin = await requireAdmin();
  if (!roles.includes(admin.role)) redirect('/admin/no-access');
  return admin;
}
