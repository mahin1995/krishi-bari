import 'server-only';
import { db, num, type Queryable } from '@/lib/db';

/**
 * All reports use Asia/Dhaka calendar days. Only DELIVERED orders count as
 * revenue, dated by delivered_at. Revenue = product sales (subtotal);
 * delivery charges are pass-through to the courier and excluded from profit.
 * COGS uses the unit_cost_price snapshotted on each order line.
 *
 * In-house production adds stock at an ESTIMATED unit cost (that value flows
 * into COGS when sold). Actual production spending is entered separately, so
 *   production adjustment = actual production cost − estimated value added to stock
 * is charged to the same period. Over a month the two together equal what was
 * really spent. Soft-deleted rows (deleted_at set) are always excluded.
 */
const TZ = 'Asia/Dhaka';
const DELIVERED_IN_RANGE = `
  SELECT o.id, o.subtotal, (o.delivered_at AT TIME ZONE '${TZ}')::date AS day
    FROM orders o
   WHERE o.status = 'DELIVERED'
     AND o.delivered_at >= ($1::date)::timestamp AT TIME ZONE '${TZ}'
     AND o.delivered_at <  ($2::date + 1)::timestamp AT TIME ZONE '${TZ}'`;

export const dhakaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

export async function getSummary(from: string, to: string, q: Queryable = db) {
  const [r] = await q.query<Record<string, unknown>>(
    `WITH d AS (${DELIVERED_IN_RANGE})
     SELECT (SELECT count(*) FROM d)::int AS orders,
            (SELECT COALESCE(SUM(subtotal), 0) FROM d) AS revenue,
            (SELECT COALESCE(SUM(oi.qty * oi.unit_cost_price), 0) FROM order_items oi JOIN d ON d.id = oi.order_id) AS cogs,
            (SELECT COALESCE(SUM(amount), 0) FROM expenses
              WHERE deleted_at IS NULL AND expense_date BETWEEN $1::date AND $2::date) AS expenses,
            (SELECT COALESCE(SUM(amount), 0) FROM production_costs
              WHERE deleted_at IS NULL AND cost_date BETWEEN $1::date AND $2::date) AS production_cost,
            (SELECT COALESCE(SUM(qty * unit_cost), 0) FROM production_entries
              WHERE deleted_at IS NULL AND production_date BETWEEN $1::date AND $2::date) AS production_absorbed,
            (SELECT count(*) FROM orders WHERE status = 'PENDING')::int AS pending_orders`,
    [from, to],
  );
  const revenue = num(r.revenue), cogs = num(r.cogs), expenses = num(r.expenses);
  const productionCost = num(r.production_cost), productionAbsorbed = num(r.production_absorbed);
  const productionAdjustment = round2(productionCost - productionAbsorbed);
  const grossProfit = round2(revenue - cogs);
  return {
    orders: r.orders as number, pendingOrders: r.pending_orders as number, revenue, cogs, grossProfit,
    productionCost, productionAbsorbed, productionAdjustment, expenses,
    netProfit: round2(grossProfit - productionAdjustment - expenses),
  };
}
export type Summary = Awaited<ReturnType<typeof getSummary>>;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Sales per product in the range (delivered orders), with cost and profit. */
export async function getTopProducts(from: string, to: string, limit = 10, q: Queryable = db) {
  const rows = await q.query<Record<string, unknown>>(
    `WITH d AS (${DELIVERED_IN_RANGE})
     SELECT oi.product_id, MAX(oi.product_name) AS name, SUM(oi.qty)::int AS qty,
            SUM(oi.qty * oi.unit_sell_price) AS revenue, SUM(oi.qty * oi.unit_cost_price) AS cogs
       FROM order_items oi JOIN d ON d.id = oi.order_id
      GROUP BY oi.product_id ORDER BY qty DESC, revenue DESC LIMIT $3`,
    [from, to, limit],
  );
  return rows.map((r) => {
    const revenue = num(r.revenue), cogs = num(r.cogs);
    return { productId: r.product_id as number, name: r.name as string, qty: r.qty as number, revenue, cogs, profit: round2(revenue - cogs) };
  });
}

export async function getDailySeries(from: string, to: string) {
  const rows = await db.query<Record<string, unknown>>(
    `WITH d AS (${DELIVERED_IN_RANGE}),
     per_day AS (
       SELECT d.day, SUM(oi.qty * oi.unit_sell_price) AS revenue, SUM(oi.qty * (oi.unit_sell_price - oi.unit_cost_price)) AS profit
         FROM d JOIN order_items oi ON oi.order_id = d.id GROUP BY d.day
     )
     SELECT g.day::date::text AS day, COALESCE(p.revenue, 0) AS revenue, COALESCE(p.profit, 0) AS profit
       FROM generate_series($1::date, $2::date, interval '1 day') AS g(day)
       LEFT JOIN per_day p ON p.day = g.day::date
      ORDER BY g.day`,
    [from, to],
  );
  return rows.map((r) => ({ day: r.day as string, revenue: num(r.revenue), profit: num(r.profit) }));
}

export async function getExpenseBreakdown(from: string, to: string) {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT c.name, SUM(e.amount) AS amount FROM expenses e JOIN expense_categories c ON c.id = e.category_id
      WHERE e.deleted_at IS NULL AND e.expense_date BETWEEN $1::date AND $2::date GROUP BY c.name ORDER BY amount DESC`,
    [from, to],
  );
  return rows.map((r) => ({ name: r.name as string, amount: num(r.amount) }));
}

/** Current price/cost/margin per product, low-stock first. */
export async function getInventory() {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT p.id, p.name, p.selling_price, p.avg_cost_price, p.stock_qty, p.low_stock_threshold, p.active,
            p.selling_price - p.avg_cost_price AS profit_per_unit,
            CASE WHEN p.selling_price > 0 THEN ROUND((p.selling_price - p.avg_cost_price) / p.selling_price * 100, 1) END AS margin_pct,
            p.stock_qty <= p.low_stock_threshold AS low_stock,
            p.stock_qty * p.avg_cost_price AS stock_value
       FROM products p
      ORDER BY p.active DESC, (p.stock_qty <= p.low_stock_threshold) DESC, p.sort_order, p.id`,
  );
  return rows.map((r) => ({
    id: r.id as number, name: r.name as string, sellingPrice: num(r.selling_price), avgCostPrice: num(r.avg_cost_price),
    stockQty: r.stock_qty as number, lowStockThreshold: r.low_stock_threshold as number, active: r.active as boolean,
    profitPerUnit: num(r.profit_per_unit), marginPct: r.margin_pct === null ? null : num(r.margin_pct),
    lowStock: r.low_stock as boolean, stockValue: num(r.stock_value),
  }));
}

export type SpendKind = 'PURCHASE' | 'PRODUCTION' | 'EXPENSE';

/** Where the money went in the range: purchases per product, production cost and other expenses per category. */
export async function getSpendBreakdown(from: string, to: string) {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT 'PURCHASE' AS kind, pr.name AS label, SUM(pi.qty * pi.buying_price) AS amount
       FROM purchase_items pi JOIN purchases pu ON pu.id = pi.purchase_id JOIN products pr ON pr.id = pi.product_id
      WHERE pu.deleted_at IS NULL AND pu.purchase_date BETWEEN $1::date AND $2::date GROUP BY pr.name
     UNION ALL
     SELECT 'PRODUCTION', c.name, SUM(pc.amount)
       FROM production_costs pc JOIN production_cost_categories c ON c.id = pc.category_id
      WHERE pc.deleted_at IS NULL AND pc.cost_date BETWEEN $1::date AND $2::date GROUP BY c.name
     UNION ALL
     SELECT 'EXPENSE', c.name, SUM(e.amount)
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
      WHERE e.deleted_at IS NULL AND e.expense_date BETWEEN $1::date AND $2::date GROUP BY c.name
     ORDER BY amount DESC`,
    [from, to],
  );
  return rows.map((r) => ({ kind: r.kind as SpendKind, label: r.label as string, amount: num(r.amount) }));
}

/** One row per month (newest first) for the last `count` months up to `lastMonth` (YYYY-MM). */
export async function getMonthlySeries(lastMonth: string, count = 12) {
  const rows = await db.query<Record<string, unknown>>(
    `WITH m AS (
       SELECT g::date AS m0, (g + interval '1 month')::date AS m1
         FROM generate_series(($1::date - ($2::int - 1) * interval '1 month'), $1::date, interval '1 month') AS g
     ), d AS (
       SELECT o.id, o.subtotal, date_trunc('month', o.delivered_at AT TIME ZONE '${TZ}')::date AS m0
         FROM orders o
        WHERE o.status = 'DELIVERED'
          AND o.delivered_at >= ((SELECT min(m0) FROM m))::timestamp AT TIME ZONE '${TZ}'
          AND o.delivered_at <  ((SELECT max(m1) FROM m))::timestamp AT TIME ZONE '${TZ}'
     )
     SELECT m.m0::text AS month, mc.status,
            (SELECT COALESCE(SUM(subtotal), 0) FROM d WHERE d.m0 = m.m0) AS revenue,
            (SELECT COALESCE(SUM(oi.qty * oi.unit_cost_price), 0) FROM d JOIN order_items oi ON oi.order_id = d.id WHERE d.m0 = m.m0) AS cogs,
            (SELECT COALESCE(SUM(amount), 0) FROM expenses
              WHERE deleted_at IS NULL AND expense_date >= m.m0 AND expense_date < m.m1) AS expenses,
            (SELECT COALESCE(SUM(amount), 0) FROM production_costs
              WHERE deleted_at IS NULL AND cost_date >= m.m0 AND cost_date < m.m1) AS production_cost,
            (SELECT COALESCE(SUM(qty * unit_cost), 0) FROM production_entries
              WHERE deleted_at IS NULL AND production_date >= m.m0 AND production_date < m.m1) AS production_absorbed
       FROM m LEFT JOIN month_closings mc ON mc.month = m.m0
      ORDER BY m.m0 DESC`,
    [`${lastMonth}-01`, count],
  );
  return rows.map((r) => {
    const revenue = num(r.revenue), cogs = num(r.cogs), expenses = num(r.expenses);
    const productionAdjustment = round2(num(r.production_cost) - num(r.production_absorbed));
    return {
      month: (r.month as string).slice(0, 7), closed: r.status === 'CLOSED',
      revenue, cogs, grossProfit: round2(revenue - cogs), productionAdjustment, expenses,
      netProfit: round2(revenue - cogs - productionAdjustment - expenses),
    };
  });
}
