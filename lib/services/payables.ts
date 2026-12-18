import 'server-only';
import { db, num, UserFacingError, withTransaction } from '@/lib/db';
import { assertMonthOpen } from './month-lock';

/**
 * Supplier dues (what the shop owes each supplier).
 *   due = opening_due + Σ purchases.total − Σ purchases.paid_amount − Σ vendor_payments.amount
 * Nothing is stored as a balance: it is always summed from the rows, so it cannot drift.
 * Soft-deleted purchases and payments never count. A negative due is an advance.
 */
export const PAYMENT_METHODS = ['CASH', 'BANK', 'MOBILE'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = { CASH: 'নগদ', BANK: 'ব্যাংক', MOBILE: 'বিকাশ / নগদ (মোবাইল)' };

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface Payable {
  vendorId: number; name: string; phone: string | null;
  opening: number; purchased: number; paidAtPurchase: number; paidLater: number; due: number;
  lastPurchase: string | null; lastPayment: string | null;
}

/** One row per supplier that has an opening due, a purchase or a payment. One query, no N+1. */
export async function getPayables(): Promise<Payable[]> {
  const rows = await db.query<Record<string, string | number | null>>(
    `WITH pur AS (
       SELECT vendor_id, SUM(total_amount) AS total, SUM(paid_amount) AS paid, MAX(purchase_date) AS last_date
         FROM purchases WHERE deleted_at IS NULL GROUP BY vendor_id
     ), pay AS (
       SELECT vendor_id, SUM(amount) AS paid, MAX(payment_date) AS last_date
         FROM vendor_payments WHERE deleted_at IS NULL GROUP BY vendor_id
     )
     SELECT v.id, v.name, v.phone, v.opening_due,
            COALESCE(pur.total, 0) AS purchased, COALESCE(pur.paid, 0) AS paid_at_purchase, COALESCE(pay.paid, 0) AS paid_later,
            pur.last_date::text AS last_purchase, pay.last_date::text AS last_payment
       FROM vendors v
       LEFT JOIN pur ON pur.vendor_id = v.id
       LEFT JOIN pay ON pay.vendor_id = v.id
      WHERE v.opening_due > 0 OR pur.vendor_id IS NOT NULL OR pay.vendor_id IS NOT NULL`,
  );
  return rows
    .map((r) => {
      const opening = num(r.opening_due as string), purchased = num(r.purchased as string);
      const paidAtPurchase = num(r.paid_at_purchase as string), paidLater = num(r.paid_later as string);
      return {
        vendorId: r.id as number, name: r.name as string, phone: r.phone as string | null,
        opening, purchased, paidAtPurchase, paidLater, due: round2(opening + purchased - paidAtPurchase - paidLater),
        lastPurchase: r.last_purchase as string | null, lastPayment: r.last_payment as string | null,
      };
    })
    .sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
}

/** Total owed to all suppliers (advances are not netted against other suppliers' dues). */
export async function getTotalPayable(): Promise<number> {
  return round2((await getPayables()).reduce((s, p) => s + Math.max(0, p.due), 0));
}

/** Later payments made in a date range (purchase-time payments are not included). */
export async function getPaymentsTotal(from: string, to: string): Promise<number> {
  const [row] = await db.query<{ amount: string }>(
    'SELECT COALESCE(SUM(amount), 0) AS amount FROM vendor_payments WHERE deleted_at IS NULL AND payment_date BETWEEN $1::date AND $2::date', [from, to],
  );
  return num(row.amount);
}

export type LedgerKind = 'OPENING' | 'PURCHASE' | 'PAYMENT';
export interface LedgerEntry {
  kind: LedgerKind; date: string | null; refId: number | null; label: string;
  /** owed: raises the due (bill, opening). paid: lowers it (paid with the bill, or a payment; 0 if deleted). */
  owed: number; paid: number; balance: number;
  method?: PaymentMethod; note?: string | null; createdBy?: string;
  deleted?: boolean; deleteReason?: string | null; deletedBy?: string;
}

/** A supplier's khata: opening due, purchases and payments by date with a running balance. */
export async function getVendorLedger(vendorId: number) {
  const [vendor] = await db.query<{ id: number; name: string; phone: string | null; address: string | null; opening_due: string }>(
    'SELECT id, name, phone, address, opening_due FROM vendors WHERE id = $1', [vendorId],
  );
  if (!vendor) return null;
  const rows = await db.query<Record<string, string | number | null>>(
    `SELECT 'PURCHASE' AS kind, pu.purchase_date::text AS day, pu.id AS ref_id, pu.total_amount AS amount, pu.paid_amount AS paid,
            NULL AS method, pu.note, u.name AS created_by, NULL::timestamptz AS deleted_at, NULL AS delete_reason, NULL AS deleted_by, NULL::int AS purchase_id, 0 AS ord
       FROM purchases pu LEFT JOIN admin_users u ON u.id = pu.created_by
      WHERE pu.vendor_id = $1 AND pu.deleted_at IS NULL
     UNION ALL
     SELECT 'PAYMENT', vp.payment_date::text, vp.id, vp.amount, NULL, vp.method, vp.note, u.name, vp.deleted_at, vp.delete_reason, du.name, vp.purchase_id, 1
       FROM vendor_payments vp
       LEFT JOIN admin_users u ON u.id = vp.created_by
       LEFT JOIN admin_users du ON du.id = vp.deleted_by
      WHERE vp.vendor_id = $1
     ORDER BY day, ord, ref_id`,
    [vendorId],
  );

  const opening = num(vendor.opening_due);
  let balance = opening;
  const entries: LedgerEntry[] = [];
  if (opening > 0) entries.push({ kind: 'OPENING', date: null, refId: null, label: 'আগের বাকি (শুরুর হিসাব)', owed: opening, paid: 0, balance: round2(balance) });
  for (const r of rows) {
    const amount = num(r.amount as string);
    if (r.kind === 'PURCHASE') {
      // One row per bill: what it cost and what was paid on the day.
      const paidNow = num(r.paid as string);
      balance += amount - paidNow;
      entries.push({
        kind: 'PURCHASE', date: r.day as string, refId: r.ref_id as number,
        label: `ক্রয় #${r.ref_id}${paidNow >= amount ? ' · পুরো টাকা দেওয়া' : paidNow > 0 ? ' · কিছু টাকা দেওয়া' : ' · পুরোটা বাকি'}`,
        owed: amount, paid: paidNow, balance: round2(balance), note: r.note as string | null, createdBy: (r.created_by as string | null) ?? '',
      });
    } else {
      const deleted = r.deleted_at !== null;
      if (!deleted) balance -= amount;
      entries.push({
        kind: 'PAYMENT', date: r.day as string, refId: r.ref_id as number,
        label: deleted ? `পরিশোধ ৳${amount} (মুছে ফেলা)` : r.purchase_id ? `পরিশোধ · ক্রয় #${r.purchase_id}-এর জন্য` : 'পরিশোধ',
        owed: 0, paid: deleted ? 0 : amount, balance: round2(balance), method: r.method as PaymentMethod, note: r.note as string | null,
        createdBy: (r.created_by as string | null) ?? '', deleted, deleteReason: r.delete_reason as string | null, deletedBy: (r.deleted_by as string | null) ?? '',
      });
    }
  }
  const purchased = round2(entries.filter((e) => e.kind === 'PURCHASE').reduce((s, e) => s + e.owed, 0));
  const paid = round2(entries.reduce((s, e) => s + e.paid, 0));
  return {
    vendor: { id: vendor.id, name: vendor.name, phone: vendor.phone, address: vendor.address, opening },
    entries, purchased, paid, due: round2(balance),
  };
}

/** Purchases of one supplier, newest first, for the "which bill is this for" select. */
export async function listVendorPurchases(vendorId: number, limit = 30) {
  const rows = await db.query<{ id: number; purchase_date: string; total_amount: string; paid_amount: string }>(
    `SELECT id, purchase_date::text, total_amount, paid_amount FROM purchases
      WHERE vendor_id = $1 AND deleted_at IS NULL ORDER BY purchase_date DESC, id DESC LIMIT $2`,
    [vendorId, limit],
  );
  return rows.map((r) => ({ id: r.id, date: r.purchase_date, total: num(r.total_amount), paidAtPurchase: num(r.paid_amount) }));
}

/** Records a payment to a supplier. Returns the due left (negative = advance). */
export async function recordVendorPayment(
  input: { vendorId: number; date: string; amount: number; method: PaymentMethod; purchaseId: number | null; note: string | null },
  userId: number | null = null,
): Promise<{ id: number; due: number }> {
  if (!(input.amount > 0)) throw new UserFacingError('টাকার পরিমাণ শূন্যের বেশি দিন');
  return withTransaction(async (tx) => {
    await assertMonthOpen(tx, input.date);
    // Row lock: two payments to the same supplier are recorded one after the other.
    const [vendor] = await tx.query<{ id: number }>('SELECT id FROM vendors WHERE id = $1 FOR UPDATE', [input.vendorId]);
    if (!vendor) throw new UserFacingError('সরবরাহকারী পাওয়া যায়নি');
    if (input.purchaseId !== null) {
      const [p] = await tx.query('SELECT 1 FROM purchases WHERE id = $1 AND vendor_id = $2 AND deleted_at IS NULL', [input.purchaseId, input.vendorId]);
      if (!p) throw new UserFacingError('এই ক্রয়টি এই সরবরাহকারীর নয়, বা মুছে ফেলা হয়েছে');
    }
    const [row] = await tx.query<{ id: number }>(
      `INSERT INTO vendor_payments (vendor_id, payment_date, amount, method, purchase_id, note, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [input.vendorId, input.date, input.amount, input.method, input.purchaseId, input.note, userId],
    );
    const [due] = await tx.query<{ due: string }>(
      `SELECT v.opening_due
              + COALESCE((SELECT SUM(total_amount - paid_amount) FROM purchases WHERE vendor_id = v.id AND deleted_at IS NULL), 0)
              - COALESCE((SELECT SUM(amount) FROM vendor_payments WHERE vendor_id = v.id AND deleted_at IS NULL), 0) AS due
         FROM vendors v WHERE v.id = $1`,
      [input.vendorId],
    );
    return { id: row.id, due: num(due.due) };
  });
}

/** Soft delete of a wrong payment: kept on record, the due goes back up, the cash comes back. */
export async function deleteVendorPayment(id: number, reason: string, userId: number): Promise<number> {
  return withTransaction(async (tx) => {
    const [p] = await tx.query<{ payment_date: string; vendor_id: number }>(
      'SELECT payment_date::text, vendor_id FROM vendor_payments WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id],
    );
    if (!p) throw new UserFacingError('পরিশোধটি পাওয়া যায়নি বা আগেই মুছে ফেলা হয়েছে।');
    await assertMonthOpen(tx, p.payment_date);
    await tx.query('UPDATE vendor_payments SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1', [id, userId, reason]);
    return p.vendor_id;
  });
}
