import 'server-only';
import { db, num, UserFacingError, withTransaction } from '@/lib/db';

export interface PurchaseLine { productId: number; qty: number; buyingPrice: number }

/**
 * Records a purchase, adds stock and recomputes the weighted average cost in
 * one statement per step (no per-item queries):
 *   newAvg = (oldQty*oldAvg + newQty*buyPrice) / (oldQty + newQty)
 */
export async function recordPurchase(input: { vendorId: number; purchaseDate: string; note: string | null; lines: PurchaseLine[] }): Promise<number> {
  if (!input.lines.length) throw new UserFacingError('Add at least one item');
  const totalPaisa = input.lines.reduce((s, l) => s + Math.round(l.buyingPrice * 100) * l.qty, 0);

  return withTransaction(async (tx) => {
    const [purchase] = await tx.query<{ id: number }>(
      'INSERT INTO purchases (vendor_id, purchase_date, note, total_amount) VALUES ($1, $2, $3, $4) RETURNING id',
      [input.vendorId, input.purchaseDate, input.note, totalPaisa / 100],
    );
    await tx.query(
      `INSERT INTO purchase_items (purchase_id, product_id, qty, buying_price)
       SELECT $1, r."productId", r.qty, r."buyingPrice"
         FROM jsonb_to_recordset($2::jsonb) AS r("productId" int, qty int, "buyingPrice" numeric)`,
      [purchase.id, JSON.stringify(input.lines)],
    );
    await tx.query(
      `WITH items AS (
         SELECT product_id, SUM(qty)::int AS qty, SUM(qty * buying_price) AS cost
           FROM purchase_items WHERE purchase_id = $1 GROUP BY product_id
       )
       UPDATE products p
          SET avg_cost_price = ROUND((p.stock_qty * p.avg_cost_price + items.cost) / (p.stock_qty + items.qty), 2),
              stock_qty = p.stock_qty + items.qty,
              updated_at = now()
         FROM items WHERE p.id = items.product_id`,
      [purchase.id],
    );
    await tx.query(
      `INSERT INTO stock_movements (product_id, type, qty, ref_type, ref_id)
       SELECT product_id, 'IN', SUM(qty)::int, 'PURCHASE', $1 FROM purchase_items WHERE purchase_id = $1 GROUP BY product_id`,
      [purchase.id],
    );
    return purchase.id;
  });
}

/** Manual correction (damage, count mismatch). Never lets stock go below zero. */
export async function adjustStock(productId: number, delta: number, note: string | null): Promise<void> {
  if (!Number.isInteger(delta) || delta === 0) throw new UserFacingError('Enter a non-zero whole number');
  await withTransaction(async (tx) => {
    const rows = await tx.query(
      'UPDATE products SET stock_qty = stock_qty + $2, updated_at = now() WHERE id = $1 AND stock_qty + $2 >= 0 RETURNING id',
      [productId, delta],
    );
    if (!rows.length) throw new UserFacingError('Stock cannot go below zero');
    await tx.query(
      `INSERT INTO stock_movements (product_id, type, qty, ref_type, note) VALUES ($1, 'ADJUST', $2, 'MANUAL', $3)`,
      [productId, delta, note],
    );
  });
}

export async function listPurchases(limit = 50) {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT pu.id, pu.purchase_date::text AS purchase_date, pu.note, pu.total_amount, v.name AS vendor_name,
            COALESCE(string_agg(pr.name || ' × ' || pi.qty || ' @ ' || pi.buying_price, ', ' ORDER BY pi.id), '') AS items
       FROM purchases pu
       JOIN vendors v ON v.id = pu.vendor_id
       LEFT JOIN purchase_items pi ON pi.purchase_id = pu.id
       LEFT JOIN products pr ON pr.id = pi.product_id
      GROUP BY pu.id, v.name
      ORDER BY pu.purchase_date DESC, pu.id DESC
      LIMIT $1`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id as number, date: r.purchase_date as string, note: r.note as string | null,
    total: num(r.total_amount), vendor: r.vendor_name as string, items: r.items as string,
  }));
}
