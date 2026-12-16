import 'server-only';
import { db, num } from '@/lib/db';

/**
 * All reports use Asia/Dhaka calendar days. Only DELIVERED orders count as
 * revenue, dated by delivered_at. Revenue = product sales (subtotal);
 * delivery charges are pass-through to the courier and excluded from profit.
 * COGS uses the unit_cost_price snapshotted on each order line.
 */
const TZ = 'Asia/Dhaka';
const DELIVERED_IN_RANGE = `
  SELECT o.id, o.subtotal, (o.delivered_at AT TIME ZONE '${TZ}')::date AS day
    FROM orders o
   WHERE o.status = 'DELIVERED'
     AND o.delivered_at >= ($1::date)::timestamp AT TIME ZONE '${TZ}'
     AND o.delivered_at <  ($2::date + 1)::timestamp AT TIME ZONE '${TZ}'`;

export const dhakaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

export async function getSummary(from: string, to: string) {
  const [r] = await db.query<Record<string, unknown>>(
    `WITH d AS (${DELIVERED_IN_RANGE})
     SELECT (SELECT count(*) FROM d)::int AS orders,
            (SELECT COALESCE(SUM(subtotal), 0) FROM d) AS revenue,
            (SELECT COALESCE(SUM(oi.qty * oi.unit_cost_price), 0) FROM order_items oi JOIN d ON d.id = oi.order_id) AS cogs,
            (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE expense_date BETWEEN $1::date AND $2::date) AS expenses,
            (SELECT count(*) FROM orders WHERE status = 'PENDING')::int AS pending_orders`,
    [from, to],
  );
  const revenue = num(r.revenue), cogs = num(r.cogs), expenses = num(r.expenses);
  return { orders: r.orders as number, pendingOrders: r.pending_orders as number, revenue, cogs, grossProfit: revenue - cogs, expenses, netProfit: revenue - cogs - expenses };
}

export async function getTopProducts(from: string, to: string, limit = 10) {
  const rows = await db.query<Record<string, unknown>>(
    `WITH d AS (${DELIVERED_IN_RANGE})
     SELECT oi.product_id, MAX(oi.product_name) AS name, SUM(oi.qty)::int AS qty,
            SUM(oi.qty * oi.unit_sell_price) AS revenue, SUM(oi.qty * (oi.unit_sell_price - oi.unit_cost_price)) AS profit
       FROM order_items oi JOIN d ON d.id = oi.order_id
      GROUP BY oi.product_id ORDER BY qty DESC, revenue DESC LIMIT $3`,
    [from, to, limit],
  );
  return rows.map((r) => ({ productId: r.product_id as number, name: r.name as string, qty: r.qty as number, revenue: num(r.revenue), profit: num(r.profit) }));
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
      WHERE e.expense_date BETWEEN $1::date AND $2::date GROUP BY c.name ORDER BY amount DESC`,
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
