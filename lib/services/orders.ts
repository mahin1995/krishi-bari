import 'server-only';
import { z } from 'zod';
import { num, UserFacingError, withTransaction, type Queryable } from '@/lib/db';
import { deliveryChargeFor, MAX_QUANTITY } from '@/lib/schemas';
import { ORDER_STATUS_LABELS } from '@/lib/admin/labels';
import { applyCoupon } from './coupons';
import { assertAvailable } from './inventory';

export const ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Allowed status transitions. Anything else is rejected. */
export const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'CANCELLED'], // cancelled after shipping = courier returned it
  DELIVERED: [],
  CANCELLED: [],
};

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
/** "+৮৮০১৭১১-১১১১১১" -> "01711111111" */
export const normalizePhone = (raw: string): string =>
  raw
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/[\s-]/g, '')
    .replace(/^\+?88(?=01)/, '');

export const CheckoutSchema = z.object({
  name: z.string().trim().min(1, 'নাম দিন').max(100),
  phone: z.string().transform(normalizePhone).pipe(z.string().regex(/^01\d{9}$/, '০১ দিয়ে শুরু ১১ সংখ্যার মোবাইল নম্বর দিন')),
  address: z.string().trim().min(5, 'পুরো ঠিকানা দিন').max(400),
  zoneId: z.coerce.number().int().positive('ডেলিভারি এলাকা বেছে নিন'),
  items: z
    .array(z.object({ slug: z.string().min(1).max(80), qty: z.number().int().min(1).max(MAX_QUANTITY) }))
    .min(1, 'কার্ট খালি')
    .max(50),
  coupon: z.string().trim().max(40).optional(),
});
export type CheckoutInput = z.input<typeof CheckoutSchema>;

const toPaisa = (taka: number) => Math.round(taka * 100);

/**
 * Creates a PENDING order. Prices always come from the database (never from
 * the browser) and are snapshotted into the order, so later price or cost
 * changes do not alter past orders or reports. Stock is NOT touched here: it
 * is booked when the order is confirmed and leaves when it is delivered.
 */
export async function createOrder(input: CheckoutInput): Promise<{ orderId: number; total: number; discount: number }> {
  const data = CheckoutSchema.parse(input);

  // Merge duplicate lines for the same product.
  const qtyBySlug = new Map<string, number>();
  for (const { slug, qty } of data.items) qtyBySlug.set(slug, Math.min(MAX_QUANTITY, (qtyBySlug.get(slug) ?? 0) + qty));
  const slugs = [...qtyBySlug.keys()];

  return withTransaction(async (tx) => {
    const [products, zones] = await Promise.all([
      tx.query<{ id: number; slug: string; name: string; selling_price: string; avg_cost_price: string }>(
        'SELECT id, slug, name, selling_price, avg_cost_price FROM products WHERE slug = ANY($1::text[]) AND active',
        [slugs],
      ),
      tx.query<{ id: number; name: string; charge: string; free_delivery_above: string | null }>(
        'SELECT id, name, charge, free_delivery_above FROM delivery_zones WHERE id = $1 AND active',
        [data.zoneId],
      ),
    ]);
    if (products.length !== slugs.length) throw new UserFacingError('কিছু পণ্য এখন আর পাওয়া যাচ্ছে না। কার্ট দেখে আবার চেষ্টা করুন।');
    const zone = zones[0];
    if (!zone) throw new UserFacingError('ডেলিভারি এলাকা বেছে নিন।');

    const lines = products.map((p) => ({
      productId: p.id,
      name: p.name,
      qty: qtyBySlug.get(p.slug)!,
      sell: num(p.selling_price),
      cost: num(p.avg_cost_price),
    }));
    const subtotalPaisa = lines.reduce((sum, l) => sum + toPaisa(l.sell) * l.qty, 0);
    const subtotal = subtotalPaisa / 100;
    const charge = deliveryChargeFor({ charge: num(zone.charge), freeDeliveryAbove: zone.free_delivery_above === null ? null : num(zone.free_delivery_above) }, subtotal);
    // Free-delivery threshold uses the items total before the coupon.
    const coupon = data.coupon ? await applyCoupon(tx, data.coupon, subtotal, true) : null;
    const discount = coupon?.discount ?? 0;
    const total = (subtotalPaisa - toPaisa(discount) + toPaisa(charge)) / 100;

    const [order] = await tx.query<{ id: number }>(
      `INSERT INTO orders (customer_name, phone, address, delivery_zone_id, delivery_zone_name, delivery_charge, subtotal, total, status, coupon_code, discount)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', $9, $10) RETURNING id`,
      [data.name, data.phone, data.address, zone.id, zone.name, charge, subtotal, total, coupon?.code ?? null, discount],
    );
    await tx.query(
      `INSERT INTO order_items (order_id, product_id, product_name, qty, unit_sell_price, unit_cost_price)
       SELECT $1, r."productId", r.name, r.qty, r.sell, r.cost
         FROM jsonb_to_recordset($2::jsonb) AS r("productId" int, name text, qty int, sell numeric, cost numeric)`,
      [order.id, JSON.stringify(lines)],
    );
    return { orderId: order.id, total, discount };
  });
}

/**
 * Atomically deducts stock for every line of an order in ONE statement.
 * `stock_qty >= need` in the WHERE clause makes the check-and-decrement
 * atomic under concurrency (row locks + re-check), so stock never goes negative.
 */
async function deductStock(tx: Queryable, orderId: number): Promise<void> {
  const [result] = await tx.query<{ needed: number; updated: number; short: string[] }>(
    `WITH need AS (
       SELECT product_id, SUM(qty)::int AS qty FROM order_items WHERE order_id = $1 GROUP BY product_id
     ), short AS (
       SELECT p.name FROM need JOIN products p ON p.id = need.product_id WHERE p.stock_qty < need.qty
     ), upd AS (
       UPDATE products p SET stock_qty = p.stock_qty - need.qty, updated_at = now()
         FROM need WHERE p.id = need.product_id AND p.stock_qty >= need.qty
       RETURNING p.id
     )
     SELECT (SELECT count(*) FROM need)::int AS needed,
            (SELECT count(*) FROM upd)::int AS updated,
            COALESCE((SELECT array_agg(name) FROM short), '{}') AS short`,
    [orderId],
  );
  if (result.updated < result.needed) {
    // Throwing rolls back the partial UPDATE above.
    throw new UserFacingError(`স্টকে যথেষ্ট পণ্য নেই${result.short.length ? `: ${result.short.join(', ')}` : ''}`);
  }
  // Re-snapshot cost at the moment stock actually leaves (moving-average COGS).
  // The creation-time snapshot can be stale, e.g. 0 when the item was ordered
  // before it was ever purchased. After confirmation the value is frozen.
  await tx.query(
    `UPDATE order_items oi SET unit_cost_price = p.avg_cost_price
       FROM products p WHERE oi.order_id = $1 AND p.id = oi.product_id`,
    [orderId],
  );
  await tx.query(
    `INSERT INTO stock_movements (product_id, type, qty, ref_type, ref_id)
     SELECT product_id, 'OUT', -SUM(qty)::int, 'ORDER', $1 FROM order_items WHERE order_id = $1 GROUP BY product_id`,
    [orderId],
  );
  await tx.query('UPDATE orders SET stock_deducted = TRUE WHERE id = $1', [orderId]);
}

async function restoreStock(tx: Queryable, orderId: number): Promise<void> {
  await tx.query(
    `WITH need AS (SELECT product_id, SUM(qty)::int AS qty FROM order_items WHERE order_id = $1 GROUP BY product_id)
     UPDATE products p SET stock_qty = p.stock_qty + need.qty, updated_at = now() FROM need WHERE p.id = need.product_id`,
    [orderId],
  );
  await tx.query(
    `INSERT INTO stock_movements (product_id, type, qty, ref_type, ref_id)
     SELECT product_id, 'RETURN', SUM(qty)::int, 'ORDER', $1 FROM order_items WHERE order_id = $1 GROUP BY product_id`,
    [orderId],
  );
  await tx.query('UPDATE orders SET stock_deducted = FALSE WHERE id = $1', [orderId]);
}

export async function changeOrderStatus(orderId: number, next: OrderStatus): Promise<void> {
  await withTransaction(async (tx) => {
    // Row lock: two admins confirming the same order cannot both deduct stock.
    const [order] = await tx.query<{ status: OrderStatus; stock_deducted: boolean }>('SELECT status, stock_deducted FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!order) throw new UserFacingError(`অর্ডার #${orderId} পাওয়া যায়নি`);
    if (!TRANSITIONS[order.status].includes(next)) {
      throw new UserFacingError(`এই অবস্থা বদল করা যায় না: ${ORDER_STATUS_LABELS[order.status]} → ${ORDER_STATUS_LABELS[next]}`);
    }

    // Confirm = book the stock (check it is there, not yet promised to another order).
    // Deliver = stock actually leaves and the cost is fixed. Cancel = put back whatever left.
    if (next === 'CONFIRMED') {
      const lines = await tx.query<{ productId: number; qty: number }>(
        'SELECT product_id AS "productId", SUM(qty)::int AS qty FROM order_items WHERE order_id = $1 GROUP BY product_id', [orderId],
      );
      await assertAvailable(tx, lines, orderId);
    }
    if (next === 'DELIVERED' && !order.stock_deducted) await deductStock(tx, orderId);
    if (next === 'CANCELLED' && order.stock_deducted) await restoreStock(tx, orderId);

    await tx.query(
      `UPDATE orders SET status = $2,
         confirmed_at = CASE WHEN $2 = 'CONFIRMED' THEN now() ELSE confirmed_at END,
         shipped_at   = CASE WHEN $2 = 'SHIPPED'   THEN now() ELSE shipped_at END,
         delivered_at = CASE WHEN $2 = 'DELIVERED' THEN now() ELSE delivered_at END,
         cancelled_at = CASE WHEN $2 = 'CANCELLED' THEN now() ELSE cancelled_at END
       WHERE id = $1`,
      [orderId, next],
    );
  });
}
