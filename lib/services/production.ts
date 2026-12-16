import 'server-only';
import { db, num, UserFacingError, withTransaction, type Queryable } from '@/lib/db';
import { assertMonthOpen, monthBounds } from './month-lock';
import { addStockAtCost, removeStockAtCost } from './inventory';

// ---------------------------------------------------------------- cost categories
export const listProductionCostCategories = () =>
  db.query<{ id: number; name: string; used: number }>(
    `SELECT c.id, c.name, count(pc.id)::int AS used FROM production_cost_categories c
       LEFT JOIN production_costs pc ON pc.category_id = c.id GROUP BY c.id ORDER BY c.name`,
  );

export async function saveProductionCostCategory(id: number | null, name: string) {
  if (id === null) await db.query('INSERT INTO production_cost_categories (name) VALUES ($1)', [name]);
  else await db.query('UPDATE production_cost_categories SET name = $2 WHERE id = $1', [id, name]);
}

export const deleteProductionCostCategory = (id: number) =>
  db.query('DELETE FROM production_cost_categories WHERE id = $1', [id]); // FK blocks used categories

// ---------------------------------------------------------------- production entries
export interface ProductionEntryInput { productId: number; date: string; qty: number; unitCost: number; note: string | null }

/** In-house production adds stock at an estimated unit cost (weighted into avg cost like a purchase). */
export async function addProductionEntry(input: ProductionEntryInput, userId: number): Promise<number> {
  return withTransaction(async (tx) => {
    await assertMonthOpen(tx, input.date);
    const [row] = await tx.query<{ id: number }>(
      `INSERT INTO production_entries (product_id, production_date, qty, unit_cost, note, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [input.productId, input.date, input.qty, input.unitCost, input.note, userId],
    );
    await addStockAtCost(tx, [{ productId: input.productId, qty: input.qty, unitCost: input.unitCost }], { type: 'IN', refType: 'PRODUCTION', refId: row.id });
    return row.id;
  });
}

/** Soft delete: marks the entry deleted and takes its stock (and stock value) back out. */
export async function deleteProductionEntry(id: number, reason: string, userId: number): Promise<void> {
  await withTransaction(async (tx) => {
    const [entry] = await tx.query<{ product_id: number; production_date: string; qty: number; unit_cost: string }>(
      `SELECT product_id, production_date::text, qty, unit_cost FROM production_entries
        WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, [id],
    );
    if (!entry) throw new UserFacingError('এন্ট্রিটি পাওয়া যায়নি বা আগেই মুছে ফেলা হয়েছে।');
    await assertMonthOpen(tx, entry.production_date);
    await removeStockAtCost(tx, [{ productId: entry.product_id, qty: entry.qty, unitCost: num(entry.unit_cost) }], { refType: 'PRODUCTION_DELETED', refId: id, note: reason });
    await tx.query('UPDATE production_entries SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1', [id, userId, reason]);
  });
}

export async function listProductionEntries(month: string, includeDeleted: boolean) {
  const { from, to } = monthBounds(month);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT e.id, e.production_date::text AS date, e.qty, e.unit_cost, e.note, p.name AS product,
            e.deleted_at, e.delete_reason, u.name AS created_by, du.name AS deleted_by
       FROM production_entries e JOIN products p ON p.id = e.product_id
       LEFT JOIN admin_users u ON u.id = e.created_by LEFT JOIN admin_users du ON du.id = e.deleted_by
      WHERE e.production_date BETWEEN $1::date AND $2::date AND ($3 OR e.deleted_at IS NULL)
      ORDER BY e.production_date DESC, e.id DESC`,
    [from, to, includeDeleted],
  );
  return rows.map((r) => ({
    id: r.id as number, date: r.date as string, qty: r.qty as number, unitCost: num(r.unit_cost), note: r.note as string | null,
    product: r.product as string, createdBy: (r.created_by as string | null) ?? '',
    deleted: r.deleted_at !== null, deleteReason: r.delete_reason as string | null, deletedBy: (r.deleted_by as string | null) ?? '',
  }));
}

/**
 * Default estimate per product for a new production entry: the actual unit cost
 * of the latest CLOSED month that produced it, else the current average cost.
 */
export async function suggestedUnitCosts(): Promise<Map<number, number>> {
  const rows = await db.query<{ id: number; rate: string }>(
    `SELECT p.id, COALESCE(last.actual_unit_cost, p.avg_cost_price) AS rate
       FROM products p
       LEFT JOIN LATERAL (
         SELECT m.actual_unit_cost FROM month_production_costs m JOIN month_closings c ON c.month = m.month
          WHERE c.status = 'CLOSED' AND m.product_id = p.id AND m.actual_unit_cost IS NOT NULL
          ORDER BY m.month DESC LIMIT 1
       ) last ON TRUE`,
  );
  return new Map(rows.map((r) => [r.id, num(r.rate)]));
}

// ---------------------------------------------------------------- production costs
export interface ProductionCostInput { date: string; productId: number | null; categoryId: number; amount: number; note: string | null }

export async function addProductionCost(input: ProductionCostInput, userId: number): Promise<void> {
  await withTransaction(async (tx) => {
    await assertMonthOpen(tx, input.date);
    await tx.query(
      `INSERT INTO production_costs (cost_date, product_id, category_id, amount, note, created_by) VALUES ($1, $2, $3, $4, $5, $6)`,
      [input.date, input.productId, input.categoryId, input.amount, input.note, userId],
    );
  });
}

export async function deleteProductionCost(id: number, reason: string, userId: number): Promise<void> {
  await withTransaction(async (tx) => {
    const [row] = await tx.query<{ cost_date: string }>(
      'SELECT cost_date::text FROM production_costs WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id],
    );
    if (!row) throw new UserFacingError('খরচটি পাওয়া যায়নি বা আগেই মুছে ফেলা হয়েছে।');
    await assertMonthOpen(tx, row.cost_date);
    await tx.query('UPDATE production_costs SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1', [id, userId, reason]);
  });
}

export async function listProductionCosts(month: string, includeDeleted: boolean) {
  const { from, to } = monthBounds(month);
  const rows = await db.query<Record<string, unknown>>(
    `SELECT pc.id, pc.cost_date::text AS date, pc.amount, pc.note, c.name AS category, p.name AS product,
            pc.deleted_at, pc.delete_reason, u.name AS created_by, du.name AS deleted_by
       FROM production_costs pc JOIN production_cost_categories c ON c.id = pc.category_id
       LEFT JOIN products p ON p.id = pc.product_id
       LEFT JOIN admin_users u ON u.id = pc.created_by LEFT JOIN admin_users du ON du.id = pc.deleted_by
      WHERE pc.cost_date BETWEEN $1::date AND $2::date AND ($3 OR pc.deleted_at IS NULL)
      ORDER BY pc.cost_date DESC, pc.id DESC`,
    [from, to, includeDeleted],
  );
  return rows.map((r) => ({
    id: r.id as number, date: r.date as string, amount: num(r.amount), note: r.note as string | null,
    category: r.category as string, product: r.product as string | null, createdBy: (r.created_by as string | null) ?? '',
    deleted: r.deleted_at !== null, deleteReason: r.delete_reason as string | null, deletedBy: (r.deleted_by as string | null) ?? '',
  }));
}

// ---------------------------------------------------------------- monthly costing
export interface ProductCosting {
  productId: number; name: string; sellingPrice: number;
  producedQty: number; estimatedCost: number; directCost: number; sharedCost: number; actualCost: number;
  actualUnitCost: number | null; estimatedUnitCost: number | null;
  /** Actual cost per unit by category (direct + share of common costs), largest first. */
  perUnitByCategory: { category: string; perUnit: number }[];
}

/**
 * Actual production cost per product for one month (monthly pool):
 *   actual = costs entered for the product + share of common costs (by produced qty)
 *   actual unit cost = actual / produced qty
 * Common costs in a month with no production stay unallocated (they still count
 * in the month's production adjustment).
 */
export async function getProductionCosting(month: string, q: Queryable = db) {
  const { from, to } = monthBounds(month);
  // Sequential on purpose: `q` may be a single transaction connection.
  const produced = await q.query<{ product_id: number; qty: number; est: string }>(
    `SELECT product_id, SUM(qty)::int AS qty, SUM(qty * unit_cost) AS est FROM production_entries
      WHERE deleted_at IS NULL AND production_date BETWEEN $1::date AND $2::date GROUP BY product_id`,
    [from, to],
  );
  const costs = await q.query<{ product_id: number | null; category: string; amount: string }>(
    `SELECT pc.product_id, c.name AS category, SUM(pc.amount) AS amount
       FROM production_costs pc JOIN production_cost_categories c ON c.id = pc.category_id
      WHERE pc.deleted_at IS NULL AND pc.cost_date BETWEEN $1::date AND $2::date
      GROUP BY pc.product_id, c.name`,
    [from, to],
  );
  const ids = [...new Set([...produced.map((p) => p.product_id), ...costs.flatMap((c) => (c.product_id === null ? [] : [c.product_id]))])];
  const products = ids.length
    ? await q.query<{ id: number; name: string; selling_price: string }>(
        'SELECT id, name, selling_price FROM products WHERE id = ANY($1::int[]) ORDER BY sort_order, id', [ids],
      )
    : [];

  const producedBy = new Map(produced.map((p) => [p.product_id, { qty: p.qty, est: num(p.est) }]));
  const totalQty = produced.reduce((s, p) => s + p.qty, 0);
  const shared = costs.filter((c) => c.product_id === null);
  const sharedTotal = shared.reduce((s, c) => s + num(c.amount), 0);
  const round = (n: number) => Math.round(n * 100) / 100;

  const rows: ProductCosting[] = products.map((p) => {
    const made = producedBy.get(p.id) ?? { qty: 0, est: 0 };
    const share = totalQty > 0 ? made.qty / totalQty : 0;
    const byCategory = new Map<string, number>();
    for (const c of costs) {
      const amount = c.product_id === p.id ? num(c.amount) : c.product_id === null ? num(c.amount) * share : 0;
      if (amount) byCategory.set(c.category, (byCategory.get(c.category) ?? 0) + amount);
    }
    const directCost = costs.filter((c) => c.product_id === p.id).reduce((s, c) => s + num(c.amount), 0);
    const sharedCost = round(sharedTotal * share);
    const actualCost = round(directCost + sharedCost);
    return {
      productId: p.id, name: p.name, sellingPrice: num(p.selling_price),
      producedQty: made.qty, estimatedCost: round(made.est), directCost: round(directCost), sharedCost, actualCost,
      actualUnitCost: made.qty > 0 ? round(actualCost / made.qty) : null,
      estimatedUnitCost: made.qty > 0 ? round(made.est / made.qty) : null,
      perUnitByCategory: made.qty > 0
        ? [...byCategory].map(([category, amount]) => ({ category, perUnit: round(amount / made.qty) })).sort((a, b) => b.perUnit - a.perUnit)
        : [],
    };
  });
  return { products: rows, unallocatedShared: totalQty > 0 ? 0 : round(sharedTotal) };
}
