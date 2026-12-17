import 'server-only';
import { db, num, UserFacingError, withTransaction, type Queryable } from '@/lib/db';
import { addStockAtCost, removeStockAtCost } from './inventory';
import { assertMonthOpen } from './month-lock';

/**
 * Refund on a DELIVERED order, full or partial, any number of times:
 *  - amount: cash paid back (≤ order total − earlier refunds); reduces revenue;
 *  - items: what came back. restock=TRUE goes back into stock at the order line's cost
 *    (that cost leaves COGS); restock=FALSE came back damaged, so its cost stays a loss.
 */
export interface RefundLine { productId: number; qty: number; restock: boolean }

const TZ = 'Asia/Dhaka';

/** Per product: sold on the order, already returned, unit cost snapshot. */
async function refundable(q: Queryable, orderId: number) {
  const rows = await q.query<{ product_id: number; name: string; sold: number; returned: number; unit_cost: string; unit_price: string }>(
    `SELECT oi.product_id, MAX(oi.product_name) AS name, SUM(oi.qty)::int AS sold,
            ROUND(SUM(oi.qty * oi.unit_cost_price) / SUM(oi.qty), 2) AS unit_cost,
            ROUND(SUM(oi.qty * oi.unit_sell_price) / SUM(oi.qty), 2) AS unit_price,
            COALESCE((SELECT SUM(ri.qty) FROM refund_items ri JOIN refunds r ON r.id = ri.refund_id
                       WHERE r.order_id = $1 AND r.deleted_at IS NULL AND ri.product_id = oi.product_id), 0)::int AS returned
       FROM order_items oi WHERE oi.order_id = $1 GROUP BY oi.product_id ORDER BY MIN(oi.id)`,
    [orderId],
  );
  return rows.map((r) => ({ productId: r.product_id, name: r.name, sold: r.sold, returned: r.returned, unitCost: num(r.unit_cost), unitPrice: num(r.unit_price) }));
}

export async function createRefund(d: { orderId: number; date: string; amount: number; reason: string; lines: RefundLine[] }, userId: number): Promise<number> {
  const lines = d.lines.filter((l) => l.qty > 0);
  if (d.amount <= 0 && !lines.length) throw new UserFacingError('ফেরতের টাকা বা ফেরত আসা পণ্য, অন্তত একটি দিন।');
  return withTransaction(async (tx) => {
    await assertMonthOpen(tx, d.date);
    const [order] = await tx.query<{ status: string; total: string; delivered_day: string | null; refunded: string }>(
      `SELECT status, total, (delivered_at AT TIME ZONE '${TZ}')::date::text AS delivered_day,
              (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE order_id = o.id AND deleted_at IS NULL) AS refunded
         FROM orders o WHERE id = $1 FOR UPDATE`,
      [d.orderId],
    );
    if (!order) throw new UserFacingError('অর্ডার পাওয়া যায়নি');
    if (order.status !== 'DELIVERED') throw new UserFacingError('শুধু ডেলিভারি হওয়া অর্ডারে রিফান্ড দেওয়া যায়। ডেলিভারির আগে হলে অর্ডার বাতিল করুন।');
    if (order.delivered_day && d.date < order.delivered_day) throw new UserFacingError('রিফান্ডের তারিখ ডেলিভারির তারিখের আগে হতে পারে না।');
    const left = Math.round((num(order.total) - num(order.refunded)) * 100) / 100;
    if (d.amount > left) throw new UserFacingError(`এই অর্ডারে সর্বোচ্চ ৳${left} ফেরত দেওয়া যায়।`);

    const items = await refundable(tx, d.orderId);
    const byId = new Map(items.map((i) => [i.productId, i]));
    const qtyByProduct = new Map<number, number>();
    for (const l of lines) qtyByProduct.set(l.productId, (qtyByProduct.get(l.productId) ?? 0) + l.qty);
    for (const [productId, qty] of qtyByProduct) {
      const item = byId.get(productId);
      if (!item) throw new UserFacingError('এই পণ্যটি অর্ডারে নেই');
      if (qty > item.sold - item.returned) throw new UserFacingError(`${item.name}: সর্বোচ্চ ${item.sold - item.returned}টি ফেরত নেওয়া যায়।`);
    }

    const [refund] = await tx.query<{ id: number }>(
      'INSERT INTO refunds (order_id, refund_date, amount, reason, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [d.orderId, d.date, d.amount, d.reason, userId],
    );
    if (lines.length) {
      const withCost = lines.map((l) => ({ ...l, unitCost: byId.get(l.productId)!.unitCost }));
      await tx.query(
        `INSERT INTO refund_items (refund_id, product_id, qty, restock, unit_cost)
         SELECT $1, r."productId", r.qty, r.restock, r."unitCost"
           FROM jsonb_to_recordset($2::jsonb) AS r("productId" int, qty int, restock boolean, "unitCost" numeric)`,
        [refund.id, JSON.stringify(withCost)],
      );
      const back = withCost.filter((l) => l.restock);
      if (back.length) await addStockAtCost(tx, back, { type: 'RETURN', refType: 'REFUND', refId: refund.id, note: d.reason });
    }
    return refund.id;
  });
}

export async function deleteRefund(id: number, reason: string, userId: number): Promise<void> {
  await withTransaction(async (tx) => {
    const [refund] = await tx.query<{ refund_date: string }>('SELECT refund_date::text FROM refunds WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!refund) throw new UserFacingError('রিফান্ডটি পাওয়া যায়নি বা আগেই মুছে ফেলা হয়েছে।');
    await assertMonthOpen(tx, refund.refund_date);
    const back = await tx.query<{ product_id: number; qty: number; unit_cost: string }>(
      'SELECT product_id, qty, unit_cost FROM refund_items WHERE refund_id = $1 AND restock', [id],
    );
    if (back.length) {
      await removeStockAtCost(tx, back.map((b) => ({ productId: b.product_id, qty: b.qty, unitCost: num(b.unit_cost) })), { refType: 'REFUND_DELETED', refId: id, note: reason });
    }
    await tx.query('UPDATE refunds SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1', [id, userId, reason]);
  });
}

/** What the order page needs: refundable lines, money left to refund, refund history. */
export async function getOrderRefunds(orderId: number) {
  const items = await refundable(db, orderId);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT r.id, r.refund_date::text AS day, r.amount, r.reason, u.name AS created_by, r.deleted_at, r.delete_reason, du.name AS deleted_by,
            COALESCE(string_agg(p.name || ' × ' || ri.qty || CASE WHEN ri.restock THEN ' (স্টকে ফেরত)' ELSE ' (নষ্ট)' END, ', ' ORDER BY ri.id), '') AS items
       FROM refunds r LEFT JOIN refund_items ri ON ri.refund_id = r.id LEFT JOIN products p ON p.id = ri.product_id
       LEFT JOIN admin_users u ON u.id = r.created_by LEFT JOIN admin_users du ON du.id = r.deleted_by
      WHERE r.order_id = $1 GROUP BY r.id, u.name, du.name ORDER BY r.id`,
    [orderId],
  );
  const refunds = rows.map((r) => ({
    id: r.id as number, date: r.day as string, amount: num(r.amount), reason: r.reason as string, items: r.items as string,
    createdBy: (r.created_by as string | null) ?? '', deleted: r.deleted_at !== null, deleteReason: r.delete_reason as string | null, deletedBy: (r.deleted_by as string | null) ?? '',
  }));
  const refunded = refunds.filter((r) => !r.deleted).reduce((s, r) => s + r.amount, 0);
  return { items, refunds, refunded: Math.round(refunded * 100) / 100 };
}
