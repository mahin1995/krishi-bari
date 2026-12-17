import 'server-only';
import { db, num } from '@/lib/db';
import { ORDER_STATUSES, type OrderStatus } from './orders';

const PAGE_SIZE = 50;

export async function listOrders(opts: { status?: OrderStatus; q?: string; page?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const status = opts.status && ORDER_STATUSES.includes(opts.status) ? opts.status : null;
  const q = opts.q?.trim() || null;
  const rows = await db.query<Record<string, unknown>>(
    `SELECT o.id, o.customer_name, o.phone, o.delivery_zone_name, o.total, o.status, o.created_at,
            (SELECT SUM(qty)::int FROM order_items WHERE order_id = o.id) AS items,
            count(*) OVER()::int AS total_count
       FROM orders o
      WHERE ($1::text IS NULL OR o.status = $1)
        AND ($2::text IS NULL OR o.phone LIKE '%' || $2 || '%' OR o.customer_name ILIKE '%' || $2 || '%' OR o.id::text = $2)
      ORDER BY o.created_at DESC
      LIMIT $3 OFFSET $4`,
    [status, q, PAGE_SIZE, (page - 1) * PAGE_SIZE],
  );
  const counts = await db.query<{ status: OrderStatus; count: number }>('SELECT status, count(*)::int AS count FROM orders GROUP BY status');
  return {
    orders: rows.map((r) => ({
      id: r.id as number, customer: r.customer_name as string, phone: r.phone as string, zone: r.delivery_zone_name as string,
      total: num(r.total), status: r.status as OrderStatus, createdAt: new Date(r.created_at as string), items: (r.items as number) ?? 0,
    })),
    total: (rows[0]?.total_count as number) ?? 0,
    page,
    pageSize: PAGE_SIZE,
    counts: Object.fromEntries(counts.map((c) => [c.status, c.count])) as Partial<Record<OrderStatus, number>>,
  };
}

export async function getOrder(id: number) {
  const [order] = await db.query<Record<string, unknown>>('SELECT * FROM orders WHERE id = $1', [id]);
  if (!order) return null;
  const items = await db.query<Record<string, unknown>>(
    'SELECT product_name, qty, unit_sell_price, unit_cost_price FROM order_items WHERE order_id = $1 ORDER BY id',
    [id],
  );
  const lines = items.map((i) => ({ name: i.product_name as string, qty: i.qty as number, sell: num(i.unit_sell_price), cost: num(i.unit_cost_price) }));
  const ts = (k: string) => (order[k] ? new Date(order[k] as string) : null);
  return {
    id: order.id as number, customer: order.customer_name as string, phone: order.phone as string, address: order.address as string,
    zone: order.delivery_zone_name as string, deliveryCharge: num(order.delivery_charge), subtotal: num(order.subtotal), total: num(order.total),
    status: order.status as OrderStatus, createdAt: ts('created_at')!, confirmedAt: ts('confirmed_at'), shippedAt: ts('shipped_at'),
    deliveredAt: ts('delivered_at'), cancelledAt: ts('cancelled_at'), lines,
    discount: num(order.discount), couponCode: order.coupon_code as string | null, stockDeducted: order.stock_deducted as boolean,
    grossProfit: lines.reduce((s, l) => s + (l.sell - l.cost) * l.qty, 0) - num(order.discount),
  };
}
