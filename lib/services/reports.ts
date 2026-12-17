import 'server-only';
import { db, num, type Queryable } from '@/lib/db';

/**
 * All reports use Asia/Dhaka calendar days. Soft-deleted rows never count.
 *
 *   revenue = online sales (delivered orders' items, dated by delivered_at) − coupon discounts
 *           + wholesale sales − refunds
 *   COGS    = cost of delivered order lines + cost of wholesale lines − cost of refunded goods put back in stock
 *   gross profit = revenue − COGS
 *   net profit   = gross profit − production adjustment − damaged stock − other expenses
 *
 * Delivery charges are pass-through to the courier and excluded from profit. Order and
 * wholesale lines carry the unit cost snapshotted when stock left. In-house production
 * adds stock at an ESTIMATED unit cost; actual production spending is entered separately, so
 *   production adjustment = actual production cost − estimated value added to stock
 * is charged to the same period. Over a month the two together equal what was really spent.
 */
const TZ = 'Asia/Dhaka';
const DELIVERED_IN_RANGE = `
  SELECT o.id, o.subtotal, (o.delivered_at AT TIME ZONE '${TZ}')::date AS day
    FROM orders o
   WHERE o.status = 'DELIVERED'
     AND o.delivered_at >= ($1::date)::timestamp AT TIME ZONE '${TZ}'
     AND o.delivered_at <  ($2::date + 1)::timestamp AT TIME ZONE '${TZ}'`;

/** Every money fact of the range as (day, kind, amount). $1 = from, $2 = to (inclusive). */
const FACTS = `
  WITH d AS (${DELIVERED_IN_RANGE})
  SELECT d.day, 'ORDERS' AS kind, 1::numeric AS amount FROM d
  UNION ALL SELECT d.day, 'SALES', d.subtotal FROM d
  UNION ALL SELECT d.day, 'DISCOUNT', o.discount FROM d JOIN orders o ON o.id = d.id WHERE o.discount > 0
  UNION ALL SELECT d.day, 'COGS', SUM(oi.qty * oi.unit_cost_price) FROM d JOIN order_items oi ON oi.order_id = d.id GROUP BY d.id, d.day
  UNION ALL SELECT ws.sale_date, 'WHOLESALE', ws.total_amount
              FROM wholesale_sales ws WHERE ws.deleted_at IS NULL AND ws.sale_date BETWEEN $1::date AND $2::date
  UNION ALL SELECT ws.sale_date, 'WHOLESALE_COGS', SUM(wi.qty * wi.unit_cost)
              FROM wholesale_sales ws JOIN wholesale_sale_items wi ON wi.sale_id = ws.id
             WHERE ws.deleted_at IS NULL AND ws.sale_date BETWEEN $1::date AND $2::date GROUP BY ws.id, ws.sale_date
  UNION ALL SELECT r.refund_date, 'REFUND', r.amount
              FROM refunds r WHERE r.deleted_at IS NULL AND r.refund_date BETWEEN $1::date AND $2::date
  UNION ALL SELECT r.refund_date, 'RESTOCKED', SUM(ri.qty * ri.unit_cost)
              FROM refunds r JOIN refund_items ri ON ri.refund_id = r.id
             WHERE r.deleted_at IS NULL AND ri.restock AND r.refund_date BETWEEN $1::date AND $2::date GROUP BY r.id, r.refund_date
  UNION ALL SELECT sd.damage_date, 'DAMAGE', sd.qty * sd.unit_cost
              FROM stock_damages sd WHERE sd.deleted_at IS NULL AND sd.damage_date BETWEEN $1::date AND $2::date
  UNION ALL SELECT e.expense_date, 'EXPENSE', e.amount
              FROM expenses e WHERE e.deleted_at IS NULL AND e.expense_date BETWEEN $1::date AND $2::date
  UNION ALL SELECT pc.cost_date, 'PROD_COST', pc.amount
              FROM production_costs pc WHERE pc.deleted_at IS NULL AND pc.cost_date BETWEEN $1::date AND $2::date
  UNION ALL SELECT pe.production_date, 'PROD_ABSORBED', pe.qty * pe.unit_cost
              FROM production_entries pe WHERE pe.deleted_at IS NULL AND pe.production_date BETWEEN $1::date AND $2::date`;

export const dhakaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Folds the per-kind totals into the profit-and-loss figures. */
function figures(k: Map<string, number>) {
  const v = (key: string) => round2(k.get(key) ?? 0);
  const sales = v('SALES'), discount = v('DISCOUNT'), wholesale = v('WHOLESALE'), refunds = v('REFUND');
  const revenue = round2(sales - discount + wholesale - refunds);
  const orderCogs = v('COGS'), wholesaleCogs = v('WHOLESALE_COGS'), restockedCost = v('RESTOCKED');
  const cogs = round2(orderCogs + wholesaleCogs - restockedCost);
  const grossProfit = round2(revenue - cogs);
  const productionCost = v('PROD_COST'), productionAbsorbed = v('PROD_ABSORBED');
  const productionAdjustment = round2(productionCost - productionAbsorbed);
  const damage = v('DAMAGE'), expenses = v('EXPENSE');
  return {
    orders: v('ORDERS'), sales, discount, wholesale, refunds, revenue, orderCogs, wholesaleCogs, restockedCost, cogs, grossProfit,
    productionCost, productionAbsorbed, productionAdjustment, damage, expenses,
    netProfit: round2(grossProfit - productionAdjustment - damage - expenses),
  };
}

export async function getSummary(from: string, to: string, q: Queryable = db) {
  const rows = await q.query<{ kind: string; amount: string }>(
    `SELECT kind, SUM(amount) AS amount FROM (${FACTS}) f GROUP BY kind
     UNION ALL SELECT 'PENDING', count(*) FROM orders WHERE status = 'PENDING'`,
    [from, to],
  );
  const k = new Map(rows.map((r) => [r.kind, num(r.amount)]));
  return { ...figures(k), pendingOrders: k.get('PENDING') ?? 0 };
}
export type Summary = Awaited<ReturnType<typeof getSummary>>;

/** Sales per product in the range (delivered orders + wholesale), with cost and profit. Refunds are not split per product. */
export async function getTopProducts(from: string, to: string, limit = 10, q: Queryable = db) {
  const rows = await q.query<Record<string, unknown>>(
    `WITH d AS (${DELIVERED_IN_RANGE}),
     lines AS (
       SELECT oi.product_id, oi.qty, oi.qty * oi.unit_sell_price AS revenue, oi.qty * oi.unit_cost_price AS cogs
         FROM order_items oi JOIN d ON d.id = oi.order_id
       UNION ALL
       SELECT wi.product_id, wi.qty, wi.qty * wi.unit_price, wi.qty * wi.unit_cost
         FROM wholesale_sale_items wi JOIN wholesale_sales ws ON ws.id = wi.sale_id
        WHERE ws.deleted_at IS NULL AND ws.sale_date BETWEEN $1::date AND $2::date
     )
     SELECT l.product_id, p.name, SUM(l.qty)::int AS qty, SUM(l.revenue) AS revenue, SUM(l.cogs) AS cogs
       FROM lines l JOIN products p ON p.id = l.product_id
      GROUP BY l.product_id, p.name ORDER BY qty DESC, revenue DESC LIMIT $3`,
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
            p.stock_qty * p.avg_cost_price AS stock_value,
            COALESCE(b.qty, 0)::int AS booked
       FROM products p
       LEFT JOIN (
         SELECT oi.product_id, SUM(oi.qty) AS qty FROM order_items oi JOIN orders o ON o.id = oi.order_id
          WHERE o.status IN ('CONFIRMED', 'SHIPPED') AND NOT o.stock_deducted GROUP BY oi.product_id
       ) b ON b.product_id = p.id
      ORDER BY p.active DESC, (p.stock_qty <= p.low_stock_threshold) DESC, p.sort_order, p.id`,
  );
  return rows.map((r) => ({
    id: r.id as number, name: r.name as string, sellingPrice: num(r.selling_price), avgCostPrice: num(r.avg_cost_price),
    stockQty: r.stock_qty as number, lowStockThreshold: r.low_stock_threshold as number, active: r.active as boolean,
    profitPerUnit: num(r.profit_per_unit), marginPct: r.margin_pct === null ? null : num(r.margin_pct),
    lowStock: r.low_stock as boolean, stockValue: num(r.stock_value), booked: r.booked as number,
    available: (r.stock_qty as number) - (r.booked as number),
  }));
}

export type SpendKind = 'PURCHASE' | 'PRODUCTION' | 'EXPENSE' | 'DAMAGE';

/** Where the money went in the range: purchases per product, production cost and other expenses per category, damaged stock per product. */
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
     UNION ALL
     SELECT 'DAMAGE', pr.name, SUM(sd.qty * sd.unit_cost)
       FROM stock_damages sd JOIN products pr ON pr.id = sd.product_id
      WHERE sd.deleted_at IS NULL AND sd.damage_date BETWEEN $1::date AND $2::date GROUP BY pr.name
     ORDER BY amount DESC`,
    [from, to],
  );
  return rows.map((r) => ({ kind: r.kind as SpendKind, label: r.label as string, amount: num(r.amount) }));
}

/** One row per month (newest first) for the last `count` months up to `lastMonth` (YYYY-MM). One query. */
export async function getMonthlySeries(lastMonth: string, count = 12) {
  const [y, m] = lastMonth.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - count, 1)).toISOString().slice(0, 10);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const rows = await db.query<{ month: string; kind: string; amount: string }>(
    `SELECT to_char(day, 'YYYY-MM') AS month, kind, SUM(amount) AS amount FROM (${FACTS}) f GROUP BY 1, 2`,
    [first, last],
  );
  const closings = await db.query<{ month: string }>(
    `SELECT to_char(month, 'YYYY-MM') AS month FROM month_closings WHERE status = 'CLOSED' AND month BETWEEN $1::date AND $2::date`, [first, last],
  );
  const closed = new Set(closings.map((c) => c.month));
  const byMonth = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (!byMonth.has(r.month)) byMonth.set(r.month, new Map());
    byMonth.get(r.month)!.set(r.kind, num(r.amount));
  }
  return Array.from({ length: count }, (_, i) => {
    const month = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7);
    return { month, closed: closed.has(month), ...figures(byMonth.get(month) ?? new Map()) };
  });
}

export interface ProductProfit {
  productId: number;
  online: { qty: number; revenue: number; cogs: number };
  wholesale: { qty: number; revenue: number; cogs: number };
  revenue: number; cogs: number; profit: number; marginPct: number | null;
}

/**
 * Per product, in the range: online sales (delivered orders) and wholesale sales,
 * each with its cost at the time of sale (weighted average of purchases and
 * own production). Coupon discounts are per order, not per product, so they are
 * returned as one total. Two queries for all products, none per product.
 */
export async function getProductProfit(from: string, to: string): Promise<{ products: Map<number, ProductProfit>; discount: number }> {
  const [rows, [d]] = await Promise.all([
    db.query<Record<string, unknown>>(
      `WITH d AS (${DELIVERED_IN_RANGE}),
       lines AS (
         SELECT oi.product_id, 'ONLINE' AS ch, oi.qty, oi.qty * oi.unit_sell_price AS revenue, oi.qty * oi.unit_cost_price AS cogs
           FROM order_items oi JOIN d ON d.id = oi.order_id
         UNION ALL
         SELECT wi.product_id, 'WHOLESALE', wi.qty, wi.qty * wi.unit_price, wi.qty * wi.unit_cost
           FROM wholesale_sale_items wi JOIN wholesale_sales ws ON ws.id = wi.sale_id
          WHERE ws.deleted_at IS NULL AND ws.sale_date BETWEEN $1::date AND $2::date
       )
       SELECT product_id, ch, SUM(qty)::int AS qty, SUM(revenue) AS revenue, SUM(cogs) AS cogs FROM lines GROUP BY product_id, ch`,
      [from, to],
    ),
    db.query<{ discount: string | null }>(`WITH d AS (${DELIVERED_IN_RANGE}) SELECT SUM(o.discount) AS discount FROM orders o JOIN d ON d.id = o.id`, [from, to]),
  ]);
  const products = new Map<number, ProductProfit>();
  const empty = () => ({ qty: 0, revenue: 0, cogs: 0 });
  for (const r of rows) {
    const id = r.product_id as number;
    const p = products.get(id) ?? { productId: id, online: empty(), wholesale: empty(), revenue: 0, cogs: 0, profit: 0, marginPct: null };
    const part = { qty: r.qty as number, revenue: num(r.revenue), cogs: num(r.cogs) };
    if (r.ch === 'ONLINE') p.online = part; else p.wholesale = part;
    p.revenue = round2(p.online.revenue + p.wholesale.revenue);
    p.cogs = round2(p.online.cogs + p.wholesale.cogs);
    p.profit = round2(p.revenue - p.cogs);
    p.marginPct = p.revenue > 0 ? Math.round((p.profit / p.revenue) * 1000) / 10 : null;
    products.set(id, p);
  }
  return { products, discount: num(d?.discount ?? 0) };
}
