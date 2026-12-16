import 'server-only';
import { UserFacingError, type Queryable } from '@/lib/db';
import { monthLabel } from '@/lib/admin/format';
import { dhakaToday } from './reports';

/** "2026-12" -> first and last day ("2026-12-01", "2026-12-31"). */
export function monthBounds(month: string) {
  const [y, m] = month.slice(0, 7).split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month.slice(0, 7)}-01`, to: `${month.slice(0, 7)}-${String(last).padStart(2, '0')}` };
}

export const currentMonth = () => dhakaToday().slice(0, 7);
const lockKey = (date: string) => `krishi-bari:month:${date.slice(0, 7)}`;

/**
 * Every write dated in a month (purchase, production, cost, expense, and their
 * deletion) calls this inside its transaction. The SHARED advisory lock lets
 * such writes run together, but waits for closeMonth (EXCLUSIVE lock), so an
 * entry can never slip into a month while it is being closed.
 */
export async function assertMonthOpen(tx: Queryable, date: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock_shared(hashtext($1))', [lockKey(date)]);
  const [row] = await tx.query<{ status: string }>('SELECT status FROM month_closings WHERE month = $1::date', [`${date.slice(0, 7)}-01`]);
  if (row?.status === 'CLOSED') {
    throw new UserFacingError(`${monthLabel(date)} মাসটি বন্ধ করা হয়েছে। এই মাসে নতুন এন্ট্রি দেওয়া বা মুছে ফেলা যাবে না।`);
  }
}

export async function lockMonthExclusive(tx: Queryable, month: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey(month)]);
}
