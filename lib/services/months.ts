import 'server-only';
import { db, UserFacingError, withTransaction } from '@/lib/db';
import { monthLabel } from '@/lib/admin/format';
import { currentMonth, lockMonthExclusive, monthBounds } from './month-lock';
import { getProductionCosting } from './production';
import { getSummary } from './reports';

/**
 * Closing a finished month:
 *  - locks it: no new entries or deletions dated in that month,
 *  - fixes each product's actual production unit cost (next month's default estimate),
 *  - stores a snapshot of the month's figures.
 * Only the OWNER may close or reopen (checked in the Server Action).
 */
export async function closeMonth(month: string, userId: number): Promise<void> {
  if (month >= currentMonth()) throw new UserFacingError('চলতি বা ভবিষ্যতের মাস বন্ধ করা যাবে না। মাস শেষ হওয়ার পর বন্ধ করুন।');
  const { from, to } = monthBounds(month);
  await withTransaction(async (tx) => {
    await lockMonthExclusive(tx, month);
    const [existing] = await tx.query<{ status: string }>('SELECT status FROM month_closings WHERE month = $1::date FOR UPDATE', [from]);
    if (existing?.status === 'CLOSED') throw new UserFacingError(`${monthLabel(month)} আগেই বন্ধ করা হয়েছে।`);

    // Sequential: one transaction connection runs one query at a time.
    const summary = await getSummary(from, to, tx);
    const costing = await getProductionCosting(month, tx);
    await tx.query(
      `INSERT INTO month_closings (month, status, closed_at, closed_by, summary) VALUES ($1::date, 'CLOSED', now(), $2, $3::jsonb)
       ON CONFLICT (month) DO UPDATE SET status = 'CLOSED', closed_at = now(), closed_by = $2, summary = $3::jsonb`,
      [from, userId, JSON.stringify({ ...summary, production: costing })],
    );
    await tx.query('DELETE FROM month_production_costs WHERE month = $1::date', [from]);
    await tx.query(
      `INSERT INTO month_production_costs (month, product_id, produced_qty, estimated_cost, actual_cost, actual_unit_cost)
       SELECT $1::date, r."productId", r."producedQty", r."estimatedCost", r."actualCost", r."actualUnitCost"
         FROM jsonb_to_recordset($2::jsonb) AS r("productId" int, "producedQty" int, "estimatedCost" numeric, "actualCost" numeric, "actualUnitCost" numeric)`,
      [from, JSON.stringify(costing.products)],
    );
  });
}

export async function reopenMonth(month: string, userId: number): Promise<void> {
  const { from } = monthBounds(month);
  await withTransaction(async (tx) => {
    await lockMonthExclusive(tx, month);
    const rows = await tx.query(
      `UPDATE month_closings SET status = 'OPEN', reopened_at = now(), reopened_by = $2 WHERE month = $1::date AND status = 'CLOSED' RETURNING month`,
      [from, userId],
    );
    if (!rows.length) throw new UserFacingError(`${monthLabel(month)} বন্ধ করা নেই।`);
    // The month's figures may change now, so its actual cost must not seed estimates.
    await tx.query('DELETE FROM month_production_costs WHERE month = $1::date', [from]);
  });
}

export async function getMonthClosing(month: string) {
  const [row] = await db.query<{ status: string; closed_at: Date | null; closed_by: string | null; reopened_at: Date | null }>(
    `SELECT mc.status, mc.closed_at, u.name AS closed_by, mc.reopened_at FROM month_closings mc
       LEFT JOIN admin_users u ON u.id = mc.closed_by WHERE mc.month = $1::date`,
    [monthBounds(month).from],
  );
  return row ? { closed: row.status === 'CLOSED', closedAt: row.closed_at, closedBy: row.closed_by, reopenedAt: row.reopened_at } : { closed: false, closedAt: null, closedBy: null, reopenedAt: null };
}
