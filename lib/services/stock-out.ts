import 'server-only';
import { db, num, UserFacingError, withTransaction } from '@/lib/db';
import { addStockAtCost, assertAvailable, takeStockOut } from './inventory';
import { assertMonthOpen, monthBounds } from './month-lock';

/**
 * Stock that leaves without an online order:
 *  - damage (spoiled, broken, expired): a loss = qty × average cost, shown in reports;
 *  - wholesale (sold to another business): revenue + its cost, cash comes in.
 * Both are soft-deleted; deleting puts the stock back at the cost it left with.
 */

// ------------------------------------------------------------------ damage
export async function recordDamage(d: { productId: number; qty: number; date: string; reason: string }, userId: number): Promise<number> {
  return withTransaction(async (tx) => {
    await assertMonthOpen(tx, d.date);
    const [row] = await tx.query<{ id: number }>(
      `INSERT INTO stock_damages (damage_date, product_id, qty, unit_cost, reason, created_by) VALUES ($1, $2, $3, 0, $4, $5) RETURNING id`,
      [d.date, d.productId, d.qty, d.reason, userId],
    );
    const costs = await takeStockOut(tx, [{ productId: d.productId, qty: d.qty }], { refType: 'DAMAGE', refId: row.id, note: d.reason });
    await tx.query('UPDATE stock_damages SET unit_cost = $2 WHERE id = $1', [row.id, costs.get(d.productId) ?? 0]);
    return row.id;
  });
}

export async function deleteDamage(id: number, reason: string, userId: number): Promise<void> {
  await withTransaction(async (tx) => {
    const [row] = await tx.query<{ damage_date: string; product_id: number; qty: number; unit_cost: string }>(
      'SELECT damage_date::text, product_id, qty, unit_cost FROM stock_damages WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id],
    );
    if (!row) throw new UserFacingError('এন্ট্রিটি পাওয়া যায়নি বা আগেই মুছে ফেলা হয়েছে।');
    await assertMonthOpen(tx, row.damage_date);
    await addStockAtCost(tx, [{ productId: row.product_id, qty: row.qty, unitCost: num(row.unit_cost) }], { type: 'RETURN', refType: 'DAMAGE_DELETED', refId: id, note: reason });
    await tx.query('UPDATE stock_damages SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1', [id, userId, reason]);
  });
}

export async function listDamages(month: string, includeDeleted = false) {
  const { from, to } = monthBounds(month);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT d.id, d.damage_date::text AS day, p.name AS product, d.qty, d.unit_cost, d.reason, u.name AS created_by,
            d.deleted_at, d.delete_reason, du.name AS deleted_by
       FROM stock_damages d JOIN products p ON p.id = d.product_id
       LEFT JOIN admin_users u ON u.id = d.created_by LEFT JOIN admin_users du ON du.id = d.deleted_by
      WHERE d.damage_date BETWEEN $1::date AND $2::date AND ($3 OR d.deleted_at IS NULL)
      ORDER BY d.damage_date DESC, d.id DESC`,
    [from, to, includeDeleted],
  );
  return rows.map((r) => ({
    id: r.id as number, date: r.day as string, product: r.product as string, qty: r.qty as number, unitCost: num(r.unit_cost),
    loss: Math.round(num(r.unit_cost) * (r.qty as number) * 100) / 100, reason: r.reason as string, createdBy: (r.created_by as string | null) ?? '',
    deleted: r.deleted_at !== null, deleteReason: r.delete_reason as string | null, deletedBy: (r.deleted_by as string | null) ?? '',
  }));
}

// ------------------------------------------------------------------ wholesale
export interface WholesaleLine { productId: number; qty: number; unitPrice: number }

export async function recordWholesale(d: { vendorId: number; date: string; note: string | null; lines: WholesaleLine[] }, userId: number): Promise<number> {
  if (!d.lines.length) throw new UserFacingError('অন্তত একটি পণ্য যোগ করুন');
  const totalPaisa = d.lines.reduce((s, l) => s + Math.round(l.unitPrice * 100) * l.qty, 0);
  return withTransaction(async (tx) => {
    await assertMonthOpen(tx, d.date);
    // Units already promised to confirmed online orders are not sold again.
    await assertAvailable(tx, d.lines);
    const [sale] = await tx.query<{ id: number }>(
      'INSERT INTO wholesale_sales (vendor_id, sale_date, note, total_amount, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [d.vendorId, d.date, d.note, totalPaisa / 100, userId],
    );
    const costs = await takeStockOut(tx, d.lines, { refType: 'WHOLESALE', refId: sale.id });
    await tx.query(
      `INSERT INTO wholesale_sale_items (sale_id, product_id, qty, unit_price, unit_cost)
       SELECT $1, r."productId", r.qty, r."unitPrice", r."unitCost"
         FROM jsonb_to_recordset($2::jsonb) AS r("productId" int, qty int, "unitPrice" numeric, "unitCost" numeric)`,
      [sale.id, JSON.stringify(d.lines.map((l) => ({ ...l, unitCost: costs.get(l.productId) ?? 0 })))],
    );
    return sale.id;
  });
}

export async function deleteWholesale(id: number, reason: string, userId: number): Promise<void> {
  await withTransaction(async (tx) => {
    const [sale] = await tx.query<{ sale_date: string }>('SELECT sale_date::text FROM wholesale_sales WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!sale) throw new UserFacingError('বিক্রিটি পাওয়া যায়নি বা আগেই মুছে ফেলা হয়েছে।');
    await assertMonthOpen(tx, sale.sale_date);
    const items = await tx.query<{ product_id: number; qty: number; unit_cost: string }>('SELECT product_id, qty, unit_cost FROM wholesale_sale_items WHERE sale_id = $1', [id]);
    await addStockAtCost(tx, items.map((i) => ({ productId: i.product_id, qty: i.qty, unitCost: num(i.unit_cost) })), { type: 'RETURN', refType: 'WHOLESALE_DELETED', refId: id, note: reason });
    await tx.query('UPDATE wholesale_sales SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1', [id, userId, reason]);
  });
}

export async function listWholesale(month: string, includeDeleted = false) {
  const { from, to } = monthBounds(month);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT ws.id, ws.sale_date::text AS day, v.name AS buyer, ws.note, ws.total_amount, u.name AS created_by,
            ws.deleted_at, ws.delete_reason, du.name AS deleted_by,
            COALESCE(SUM(wi.qty * wi.unit_cost), 0) AS cost,
            COALESCE(string_agg(p.name || ' × ' || wi.qty || ' @ ৳' || wi.unit_price, ', ' ORDER BY wi.id), '') AS items
       FROM wholesale_sales ws JOIN vendors v ON v.id = ws.vendor_id
       LEFT JOIN wholesale_sale_items wi ON wi.sale_id = ws.id LEFT JOIN products p ON p.id = wi.product_id
       LEFT JOIN admin_users u ON u.id = ws.created_by LEFT JOIN admin_users du ON du.id = ws.deleted_by
      WHERE ws.sale_date BETWEEN $1::date AND $2::date AND ($3 OR ws.deleted_at IS NULL)
      GROUP BY ws.id, v.name, u.name, du.name
      ORDER BY ws.sale_date DESC, ws.id DESC`,
    [from, to, includeDeleted],
  );
  return rows.map((r) => {
    const total = num(r.total_amount), cost = num(r.cost);
    return {
      id: r.id as number, date: r.day as string, buyer: r.buyer as string, note: r.note as string | null, items: r.items as string,
      total, cost, profit: Math.round((total - cost) * 100) / 100, createdBy: (r.created_by as string | null) ?? '',
      deleted: r.deleted_at !== null, deleteReason: r.delete_reason as string | null, deletedBy: (r.deleted_by as string | null) ?? '',
    };
  });
}
