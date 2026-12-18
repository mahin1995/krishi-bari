import 'server-only';
import { db, num, UserFacingError, withTransaction } from '@/lib/db';
import { assertMonthOpen, monthBounds } from './month-lock';

/**
 * Cash book. Money in: delivered orders (what the customer paid, delivery included) and
 * wholesale sales. Money out: refunds, what was paid for purchases on the day, later payments
 * to suppliers (any method counts as cash), expenses, production costs. Plus
 * hand-written entries (opening balance, owner deposit / withdrawal...). Assumes
 * everything is paid in cash on its entry date. Nothing is stored twice: rows are
 * read from their own tables. Soft-deleted rows never count.
 */
const TZ = 'Asia/Dhaka';
export type CashKind = 'ORDER' | 'WHOLESALE' | 'REFUND' | 'PURCHASE' | 'VENDOR_PAYMENT' | 'EXPENSE' | 'PRODUCTION' | 'MANUAL';

/** $1 = from (inclusive), $2 = to (inclusive). amount is signed: + in, − out. */
const CASH_FACTS = `
  SELECT (o.delivered_at AT TIME ZONE '${TZ}')::date AS day, 'ORDER' AS kind, o.id AS ref_id,
         'অর্ডার #' || o.id || ' · ' || o.customer_name AS label, o.total AS amount
    FROM orders o
   WHERE o.status = 'DELIVERED'
     AND o.delivered_at >= ($1::date)::timestamp AT TIME ZONE '${TZ}' AND o.delivered_at < ($2::date + 1)::timestamp AT TIME ZONE '${TZ}'
  UNION ALL
  SELECT ws.sale_date, 'WHOLESALE', ws.id, 'পাইকারি বিক্রি · ' || v.name, ws.total_amount
    FROM wholesale_sales ws JOIN vendors v ON v.id = ws.vendor_id
   WHERE ws.deleted_at IS NULL AND ws.sale_date BETWEEN $1::date AND $2::date
  UNION ALL
  SELECT r.refund_date, 'REFUND', r.order_id, 'রিফান্ড · অর্ডার #' || r.order_id, -r.amount
    FROM refunds r WHERE r.deleted_at IS NULL AND r.amount > 0 AND r.refund_date BETWEEN $1::date AND $2::date
  UNION ALL
  SELECT pu.purchase_date, 'PURCHASE', pu.id,
         'ক্রয় · ' || v.name || CASE WHEN pu.paid_amount < pu.total_amount THEN ' (বাকি ৳' || trim_scale(pu.total_amount - pu.paid_amount) || ')' ELSE '' END,
         -pu.paid_amount
    FROM purchases pu JOIN vendors v ON v.id = pu.vendor_id
   WHERE pu.deleted_at IS NULL AND pu.paid_amount > 0 AND pu.purchase_date BETWEEN $1::date AND $2::date
  UNION ALL
  SELECT vp.payment_date, 'VENDOR_PAYMENT', vp.vendor_id, 'সরবরাহকারীকে পরিশোধ · ' || v.name, -vp.amount
    FROM vendor_payments vp JOIN vendors v ON v.id = vp.vendor_id
   WHERE vp.deleted_at IS NULL AND vp.payment_date BETWEEN $1::date AND $2::date
  UNION ALL
  SELECT e.expense_date, 'EXPENSE', e.id, 'খরচ · ' || c.name || COALESCE(' · ' || e.note, ''), -e.amount
    FROM expenses e JOIN expense_categories c ON c.id = e.category_id
   WHERE e.deleted_at IS NULL AND e.expense_date BETWEEN $1::date AND $2::date
  UNION ALL
  SELECT pc.cost_date, 'PRODUCTION', pc.id, 'উৎপাদন খরচ · ' || c.name, -pc.amount
    FROM production_costs pc JOIN production_cost_categories c ON c.id = pc.category_id
   WHERE pc.deleted_at IS NULL AND pc.cost_date BETWEEN $1::date AND $2::date
  UNION ALL
  SELECT ce.entry_date, 'MANUAL', ce.id, ce.note, CASE WHEN ce.direction = 'IN' THEN ce.amount ELSE -ce.amount END
    FROM cash_entries ce WHERE ce.deleted_at IS NULL AND ce.entry_date BETWEEN $1::date AND $2::date`;

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function getCashBook(month: string) {
  const { from, to } = monthBounds(month);
  const [opening] = await db.query<{ amount: string }>(
    `SELECT COALESCE(SUM(amount), 0) AS amount FROM (${CASH_FACTS}) f`, ['2000-01-01', addDays(from, -1)],
  );
  const rows = await db.query<{ day: string; kind: CashKind; ref_id: number; label: string; amount: string }>(
    `SELECT day::text, kind, ref_id, label, amount FROM (${CASH_FACTS}) f ORDER BY day, kind, ref_id`, [from, to],
  );
  let balance = num(opening.amount);
  const openingBalance = round2(balance);
  const entries = rows.map((r) => {
    const amount = num(r.amount);
    balance += amount;
    return { date: r.day, kind: r.kind, refId: r.ref_id, label: r.label, amount, balance: round2(balance) };
  });
  const cashIn = round2(entries.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0));
  const cashOut = round2(-entries.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0));
  const byKind = new Map<CashKind, number>();
  for (const e of entries) byKind.set(e.kind, round2((byKind.get(e.kind) ?? 0) + e.amount));
  return { openingBalance, cashIn, cashOut, closingBalance: round2(balance), entries, byKind: [...byKind].map(([kind, amount]) => ({ kind, amount })) };
}

/** Cash in hand today (all time). */
export async function getCashBalance(): Promise<number> {
  const [row] = await db.query<{ amount: string }>(`SELECT COALESCE(SUM(amount), 0) AS amount FROM (${CASH_FACTS}) f`, ['2000-01-01', '2999-12-31']);
  return round2(num(row.amount));
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ manual entries
export async function addCashEntry(d: { date: string; direction: 'IN' | 'OUT'; amount: number; note: string }, userId: number): Promise<void> {
  if (d.amount <= 0) throw new UserFacingError('টাকার পরিমাণ শূন্যের বেশি দিন');
  await withTransaction(async (tx) => {
    await assertMonthOpen(tx, d.date);
    await tx.query('INSERT INTO cash_entries (entry_date, direction, amount, note, created_by) VALUES ($1, $2, $3, $4, $5)', [d.date, d.direction, d.amount, d.note, userId]);
  });
}

export async function deleteCashEntry(id: number, reason: string, userId: number): Promise<void> {
  await withTransaction(async (tx) => {
    const [row] = await tx.query<{ entry_date: string }>('SELECT entry_date::text FROM cash_entries WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!row) throw new UserFacingError('এন্ট্রিটি পাওয়া যায়নি বা আগেই মুছে ফেলা হয়েছে।');
    await assertMonthOpen(tx, row.entry_date);
    await tx.query('UPDATE cash_entries SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1', [id, userId, reason]);
  });
}

export async function listCashEntries(month: string, includeDeleted = false) {
  const { from, to } = monthBounds(month);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT ce.id, ce.entry_date::text AS day, ce.direction, ce.amount, ce.note, u.name AS created_by, ce.deleted_at, ce.delete_reason, du.name AS deleted_by
       FROM cash_entries ce LEFT JOIN admin_users u ON u.id = ce.created_by LEFT JOIN admin_users du ON du.id = ce.deleted_by
      WHERE ce.entry_date BETWEEN $1::date AND $2::date AND ($3 OR ce.deleted_at IS NULL)
      ORDER BY ce.entry_date DESC, ce.id DESC`,
    [from, to, includeDeleted],
  );
  return rows.map((r) => ({
    id: r.id as number, date: r.day as string, direction: r.direction as 'IN' | 'OUT', amount: num(r.amount), note: r.note as string,
    createdBy: (r.created_by as string | null) ?? '', deleted: r.deleted_at !== null, deleteReason: r.delete_reason as string | null, deletedBy: (r.deleted_by as string | null) ?? '',
  }));
}
