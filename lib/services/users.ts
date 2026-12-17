import 'server-only';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import type { Role } from '@/lib/auth/roles';
import { db, UserFacingError, withTransaction, type Queryable } from '@/lib/db';

export async function listUsers() {
  return db.query<{ id: number; name: string; username: string; role: Role; active: boolean; created_at: Date }>(
    'SELECT id, name, username, role, active, created_at FROM admin_users ORDER BY active DESC, role, name, username',
  );
}

const USERNAME_TAKEN = 'এই ইউজারনেম আগে থেকেই আছে, অন্য একটা দিন।';
const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === '23505';

export async function createUser(d: { name: string; username: string; password: string; role: Role }) {
  try {
    await db.query('INSERT INTO admin_users (name, username, password_hash, role) VALUES ($1, $2, $3, $4)', [d.name, d.username.toLowerCase(), await hashPassword(d.password), d.role]);
  } catch (e) {
    if (isUniqueViolation(e)) throw new UserFacingError(USERNAME_TAKEN);
    throw e;
  }
}

/** At least one active OWNER must remain, or nobody could manage users or close months. */
async function assertOwnerRemains(tx: Queryable) {
  const owners = await tx.query("SELECT id FROM admin_users WHERE role = 'OWNER' AND active FOR UPDATE");
  if (owners.length === 0) throw new UserFacingError('অন্তত একজন সক্রিয় মালিক (Owner) থাকতে হবে।');
}

export async function updateUser(id: number, d: { name: string; username: string; role: Role; active: boolean }, actingUserId: number) {
  if (id === actingUserId && (d.role !== 'OWNER' || !d.active)) {
    throw new UserFacingError('নিজের ভূমিকা বদলানো বা নিজেকে নিষ্ক্রিয় করা যাবে না।');
  }
  try {
    await withTransaction(async (tx) => {
      const rows = await tx.query('UPDATE admin_users SET name = $2, username = $3, role = $4, active = $5 WHERE id = $1 RETURNING id', [id, d.name, d.username.toLowerCase(), d.role, d.active]);
      if (!rows.length) throw new UserFacingError('ইউজার পাওয়া যায়নি');
      await assertOwnerRemains(tx);
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new UserFacingError(USERNAME_TAKEN);
    throw e;
  }
}

export async function resetPassword(id: number, password: string) {
  const rows = await db.query('UPDATE admin_users SET password_hash = $2 WHERE id = $1 RETURNING id', [id, await hashPassword(password)]);
  if (!rows.length) throw new UserFacingError('ইউজার পাওয়া যায়নি');
}

export async function changeOwnPassword(userId: number, current: string, next: string) {
  const [row] = await db.query<{ password_hash: string }>('SELECT password_hash FROM admin_users WHERE id = $1', [userId]);
  if (!row || !(await verifyPassword(current, row.password_hash))) throw new UserFacingError('বর্তমান পাসওয়ার্ড সঠিক নয়');
  await db.query('UPDATE admin_users SET password_hash = $2 WHERE id = $1', [userId, await hashPassword(next)]);
}
