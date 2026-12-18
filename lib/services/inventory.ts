import 'server-only';
import { db, num, UserFacingError, withTransaction, type Queryable } from '@/lib/db';
import { assertMonthOpen } from './month-lock';

export interface PurchaseLine { productId: number; qty: number; buyingPrice: number }
export interface CostLine { productId: number; qty: number; unitCost: number }

const linesJson = (lines: CostLine[]) => JSON.stringify(lines);
const ITEMS = `SELECT r."productId" AS product_id, SUM(r.qty)::int AS qty, SUM(r.qty * r."unitCost") AS cost
                 FROM jsonb_to_recordset($1::jsonb) AS r("productId" int, qty int, "unitCost" numeric) GROUP BY 1`;

/**
 * Adds stock and folds its value into the weighted average cost, one statement for all lines:
 *   newAvg = (stock*avg + qty*unitCost) / (stock + qty)
 */
export async function addStockAtCost(tx: Queryable, lines: CostLine[], ref: { type: 'IN' | 'ADJUST' | 'RETURN'; refType: string; refId?: number; note?: string | null }) {
  await tx.query(
    `WITH items AS (${ITEMS})
     UPDATE products p
        SET avg_cost_price = ROUND((p.stock_qty * p.avg_cost_price + items.cost) / (p.stock_qty + items.qty), 2),
            stock_qty = p.stock_qty + items.qty, updated_at = now()
       FROM items WHERE p.id = items.product_id`,
    [linesJson(lines)],
  );
  await tx.query(
    `INSERT INTO stock_movements (product_id, type, qty, ref_type, ref_id, note)
     SELECT product_id, $2::text, qty, $3::text, $4::int, $5::text FROM (${ITEMS}) items`,
    [linesJson(lines), ref.type, ref.refType, ref.refId ?? null, ref.note ?? null],
  );
}

/**
 * Reverses addStockAtCost (used when a wrong purchase / production entry is deleted):
 * removes the qty AND the value it added, so the average cost goes back too.
 * Fails if that stock has already been sold, since it cannot be taken back.
 */
export async function removeStockAtCost(tx: Queryable, lines: CostLine[], ref: { refType: string; refId: number; note?: string | null }) {
  const [result] = await tx.query<{ needed: number; updated: number; short: string[] }>(
    `WITH items AS (${ITEMS}),
     short AS (SELECT p.name FROM items JOIN products p ON p.id = items.product_id WHERE p.stock_qty < items.qty),
     upd AS (
       UPDATE products p
          SET avg_cost_price = CASE WHEN p.stock_qty > items.qty
                                    THEN GREATEST(0, ROUND((p.stock_qty * p.avg_cost_price - items.cost) / (p.stock_qty - items.qty), 2))
                                    ELSE p.avg_cost_price END,
              stock_qty = p.stock_qty - items.qty, updated_at = now()
         FROM items WHERE p.id = items.product_id AND p.stock_qty >= items.qty
       RETURNING p.id
     )
     SELECT (SELECT count(*) FROM items)::int AS needed, (SELECT count(*) FROM upd)::int AS updated,
            COALESCE((SELECT array_agg(name) FROM short), '{}') AS short`,
    [linesJson(lines)],
  );
  if (result.updated < result.needed) {
    throw new UserFacingError(
      `স্টকে যথেষ্ট পরিমাণ নেই, তাই এন্ট্রিটি মোছা যাচ্ছে না: ${result.short.join(', ')}। এই মালের কিছু ইতিমধ্যে বিক্রি হয়ে গেছে।`,
    );
  }
  await tx.query(
    `INSERT INTO stock_movements (product_id, type, qty, ref_type, ref_id, note)
     SELECT product_id, 'ADJUST', -qty, $2::text, $3::int, $4::text FROM (${ITEMS}) items`,
    [linesJson(lines), ref.refType, ref.refId, ref.note ?? null],
  );
}

export interface QtyLine { productId: number; qty: number }
const QTY_ITEMS = `SELECT r."productId" AS product_id, SUM(r.qty)::int AS qty
                     FROM jsonb_to_recordset($1::jsonb) AS r("productId" int, qty int) GROUP BY 1`;

/**
 * Stock that can still be promised: stock − qty booked by confirmed/shipped orders
 * whose stock has not left yet (stock leaves at delivery). Locks the product rows,
 * so two confirmations or sales cannot both take the same last units.
 */
export async function assertAvailable(tx: Queryable, lines: QtyLine[], excludeOrderId: number | null = null) {
  const short = await tx.query<{ name: string; available: number }>(
    `WITH items AS (${QTY_ITEMS}),
     locked AS (SELECT p.id, p.name, p.stock_qty FROM products p JOIN items ON items.product_id = p.id FOR UPDATE OF p),
     booked AS (
       SELECT oi.product_id, SUM(oi.qty)::int AS qty FROM order_items oi JOIN orders o ON o.id = oi.order_id
        WHERE o.status IN ('CONFIRMED', 'SHIPPED') AND NOT o.stock_deducted AND o.id IS DISTINCT FROM $2::int
          AND oi.product_id IN (SELECT product_id FROM items)
        GROUP BY oi.product_id
     )
     SELECT l.name, (l.stock_qty - COALESCE(b.qty, 0))::int AS available
       FROM locked l JOIN items ON items.product_id = l.id LEFT JOIN booked b ON b.product_id = l.id
      WHERE l.stock_qty - COALESCE(b.qty, 0) < items.qty`,
    [JSON.stringify(lines), excludeOrderId],
  );
  if (short.length) {
    throw new UserFacingError(`স্টকে যথেষ্ট পণ্য নেই (অন্য নিশ্চিত অর্ডারের মাল বাদে): ${short.map((s) => `${s.name} (আছে ${Math.max(0, s.available)})`).join(', ')}`);
  }
}

/**
 * Takes stock out at the current average cost (average unchanged), all lines in one statement,
 * and returns each product's unit cost at that moment. Never lets stock go negative.
 */
export async function takeStockOut(tx: Queryable, lines: QtyLine[], ref: { refType: string; refId: number; note?: string | null }): Promise<Map<number, number>> {
  const [result] = await tx.query<{ needed: number; updated: { id: number; cost: string }[] | null; short: string[] }>(
    `WITH items AS (${QTY_ITEMS}),
     short AS (SELECT p.name FROM items JOIN products p ON p.id = items.product_id WHERE p.stock_qty < items.qty),
     upd AS (
       UPDATE products p SET stock_qty = p.stock_qty - items.qty, updated_at = now()
         FROM items WHERE p.id = items.product_id AND p.stock_qty >= items.qty
       RETURNING p.id, p.avg_cost_price
     )
     SELECT (SELECT count(*) FROM items)::int AS needed,
            (SELECT json_agg(json_build_object('id', id, 'cost', avg_cost_price)) FROM upd) AS updated,
            COALESCE((SELECT array_agg(name) FROM short), '{}') AS short`,
    [JSON.stringify(lines)],
  );
  const updated = result.updated ?? [];
  if (updated.length < result.needed) throw new UserFacingError(`স্টকে যথেষ্ট পণ্য নেই: ${result.short.join(', ')}`);
  await tx.query(
    `INSERT INTO stock_movements (product_id, type, qty, ref_type, ref_id, note)
     SELECT product_id, 'OUT', -qty, $2::text, $3::int, $4::text FROM (${QTY_ITEMS}) items`,
    [JSON.stringify(lines), ref.refType, ref.refId, ref.note ?? null],
  );
  return new Map(updated.map((u) => [u.id, num(u.cost)]));
}

/**
 * Records a purchase, adds stock and recomputes the weighted average cost.
 * `paidAmount` is what was paid on the day (default: the whole bill); the rest is owed to the supplier.
 */
export async function recordPurchase(input: { vendorId: number; purchaseDate: string; note: string | null; lines: PurchaseLine[]; paidAmount?: number }, userId: number | null = null): Promise<number> {
  if (!input.lines.length) throw new UserFacingError('অন্তত একটি পণ্য যোগ করুন');
  const totalPaisa = input.lines.reduce((s, l) => s + Math.round(l.buyingPrice * 100) * l.qty, 0);
  const paidPaisa = input.paidAmount === undefined ? totalPaisa : Math.round(input.paidAmount * 100);
  if (paidPaisa < 0 || paidPaisa > totalPaisa) throw new UserFacingError(`দেওয়া টাকা ০ থেকে বিলের মোট ৳${totalPaisa / 100}-এর মধ্যে হতে হবে`);

  return withTransaction(async (tx) => {
    await assertMonthOpen(tx, input.purchaseDate);
    const [purchase] = await tx.query<{ id: number }>(
      'INSERT INTO purchases (vendor_id, purchase_date, note, total_amount, paid_amount, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [input.vendorId, input.purchaseDate, input.note, totalPaisa / 100, paidPaisa / 100, userId],
    );
    await tx.query(
      `INSERT INTO purchase_items (purchase_id, product_id, qty, buying_price)
       SELECT $1, r."productId", r.qty, r."buyingPrice"
         FROM jsonb_to_recordset($2::jsonb) AS r("productId" int, qty int, "buyingPrice" numeric)`,
      [purchase.id, JSON.stringify(input.lines)],
    );
    await addStockAtCost(tx, input.lines.map((l) => ({ productId: l.productId, qty: l.qty, unitCost: l.buyingPrice })), { type: 'IN', refType: 'PURCHASE', refId: purchase.id });
    return purchase.id;
  });
}

/** Soft delete of a wrong purchase: kept for the record, its stock and cost are reversed. */
export async function deletePurchase(id: number, reason: string, userId: number): Promise<void> {
  await withTransaction(async (tx) => {
    const [purchase] = await tx.query<{ purchase_date: string }>(
      'SELECT purchase_date::text FROM purchases WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id],
    );
    if (!purchase) throw new UserFacingError('ক্রয়টি পাওয়া যায়নি বা আগেই মুছে ফেলা হয়েছে।');
    await assertMonthOpen(tx, purchase.purchase_date);
    const items = await tx.query<{ product_id: number; qty: number; buying_price: string }>(
      'SELECT product_id, qty, buying_price FROM purchase_items WHERE purchase_id = $1', [id],
    );
    await removeStockAtCost(tx, items.map((i) => ({ productId: i.product_id, qty: i.qty, unitCost: num(i.buying_price) })), { refType: 'PURCHASE_DELETED', refId: id, note: reason });
    await tx.query('UPDATE purchases SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1', [id, userId, reason]);
  });
}

/**
 * Count correction (stock count did not match): only quantity and reason, no price.
 * The average cost stays as it is. Damage and sales to other businesses have their own
 * entries (stock-out.ts) so their value shows up in the reports.
 */
export async function adjustStock(productId: number, delta: number, note: string | null, unitCost: number | null = null): Promise<void> {
  if (!Number.isInteger(delta) || delta === 0) throw new UserFacingError('শূন্য ছাড়া একটি পূর্ণ সংখ্যা দিন (যেমন 5 বা -2)');
  await withTransaction(async (tx) => {
    if (delta > 0 && unitCost !== null) {
      await addStockAtCost(tx, [{ productId, qty: delta, unitCost }], { type: 'ADJUST', refType: 'MANUAL', note });
      return;
    }
    const rows = await tx.query(
      'UPDATE products SET stock_qty = stock_qty + $2, updated_at = now() WHERE id = $1 AND stock_qty + $2 >= 0 RETURNING id',
      [productId, delta],
    );
    if (!rows.length) throw new UserFacingError('স্টক শূন্যের নিচে নামতে পারে না');
    await tx.query(
      `INSERT INTO stock_movements (product_id, type, qty, ref_type, note) VALUES ($1, 'ADJUST', $2, 'MANUAL', $3)`,
      [productId, delta, note],
    );
  });
}

export async function listPurchases(includeDeleted = false, limit = 50) {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT pu.id, pu.purchase_date::text AS purchase_date, pu.note, pu.total_amount, pu.paid_amount, pu.vendor_id, v.name AS vendor_name,
            pu.deleted_at, pu.delete_reason, u.name AS created_by, du.name AS deleted_by,
            COALESCE(string_agg(pr.name || ' × ' || pi.qty || ' @ ৳' || pi.buying_price, ', ' ORDER BY pi.id), '') AS items
       FROM purchases pu
       JOIN vendors v ON v.id = pu.vendor_id
       LEFT JOIN purchase_items pi ON pi.purchase_id = pu.id
       LEFT JOIN products pr ON pr.id = pi.product_id
       LEFT JOIN admin_users u ON u.id = pu.created_by
       LEFT JOIN admin_users du ON du.id = pu.deleted_by
      WHERE $2 OR pu.deleted_at IS NULL
      GROUP BY pu.id, v.name, u.name, du.name
      ORDER BY pu.purchase_date DESC, pu.id DESC
      LIMIT $1`,
    [limit, includeDeleted],
  );
  return rows.map((r) => ({
    id: r.id as number, date: r.purchase_date as string, note: r.note as string | null,
    total: num(r.total_amount), paid: num(r.paid_amount), vendorId: r.vendor_id as number, vendor: r.vendor_name as string, items: r.items as string, createdBy: (r.created_by as string | null) ?? '',
    deleted: r.deleted_at !== null, deleteReason: r.delete_reason as string | null, deletedBy: (r.deleted_by as string | null) ?? '',
  }));
}

/** Recent stock movements for one product (the "why did stock change" history). */
export async function listStockMovements(productId: number, limit = 30) {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT id, type, qty, ref_type, ref_id, note, created_at FROM stock_movements
      WHERE product_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
    [productId, limit],
  );
  return rows.map((r) => ({
    id: r.id as number, qty: r.qty as number, refType: r.ref_type as string | null, refId: r.ref_id as number | null,
    note: r.note as string | null, createdAt: new Date(r.created_at as string),
  }));
}
