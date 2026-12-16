/**
 * Integration test of order / stock / purchase rules against a DISPOSABLE
 * local database. Refuses to run against anything but localhost.
 *   npx tsx --conditions=react-server scripts/test-business-logic.ts
 */
import './_env';
import assert from 'node:assert/strict';
import { closeDb, db, getDatabaseUrl } from '@/lib/db';
import { adjustStock, recordPurchase } from '@/lib/services/inventory';
import { changeOrderStatus, createOrder } from '@/lib/services/orders';
import { getSummary, dhakaToday } from '@/lib/services/reports';

const stock = async (slug: string) =>
  (await db.query<{ stock_qty: number; avg_cost_price: string }>('SELECT stock_qty, avg_cost_price FROM products WHERE slug = $1', [slug]))[0];
const pid = async (slug: string) => (await db.query<{ id: number }>('SELECT id FROM products WHERE slug = $1', [slug]))[0].id;
const rejects = async (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: Error) => re.test(e.message));

async function main() {
  assert.match(getDatabaseUrl(), /@(localhost|127\.0\.0\.1)/, 'test must run against a local database');
  await db.query(`TRUNCATE orders, order_items, purchases, purchase_items, stock_movements, vendors, expenses RESTART IDENTITY CASCADE`);
  await db.query(`UPDATE products SET stock_qty = 0, avg_cost_price = 0`);
  const [vendor] = await db.query<{ id: number }>(`INSERT INTO vendors (name) VALUES ('Test vendor') RETURNING id`);
  const oil = await pid('oil'), dal = await pid('dal');
  const today = dhakaToday();

  // Weighted average cost: (10*300 + 10*340) / 20 = 320
  await recordPurchase({ vendorId: vendor.id, purchaseDate: today, note: null, lines: [{ productId: oil, qty: 10, buyingPrice: 300 }] });
  await recordPurchase({ vendorId: vendor.id, purchaseDate: today, note: null, lines: [{ productId: oil, qty: 10, buyingPrice: 340 }] });
  assert.deepEqual(await stock('oil'), { stock_qty: 20, avg_cost_price: '320.00' });
  console.log('✔ purchase adds stock and recomputes weighted average cost (320.00)');

  // Order snapshot: prices from DB, not client
  const { orderId, total } = await createOrder({ name: 'Test', phone: '+৮৮০১৭১১১১১১১১', address: 'Mirpur, Dhaka', zoneId: 2, items: [{ slug: 'oil', qty: 2 }, { slug: 'dal', qty: 1 }] });
  assert.equal(total, 2 * 390 + 140 + 130);
  const [snap] = await db.query<{ unit_cost_price: string; phone: string }>(
    'SELECT unit_cost_price, o.phone FROM order_items JOIN orders o ON o.id = order_id WHERE order_id = $1 AND product_id = $2', [orderId, oil]);
  assert.equal(snap.unit_cost_price, '320.00');
  assert.equal(snap.phone, '01711111111');
  console.log('✔ order snapshots sell/cost price and delivery charge; phone normalised');

  // Insufficient stock (dal = 0) rolls back the whole confirmation
  await rejects(changeOrderStatus(orderId, 'CONFIRMED'), /Insufficient stock: সোনা মুগ ডাল/);
  assert.equal((await stock('oil')).stock_qty, 20, 'oil must not be deducted when dal is short');
  console.log('✔ insufficient stock rejects confirmation and rolls back other lines');

  await recordPurchase({ vendorId: vendor.id, purchaseDate: today, note: null, lines: [{ productId: dal, qty: 5, buyingPrice: 100 }] });
  await changeOrderStatus(orderId, 'CONFIRMED');
  assert.equal((await stock('oil')).stock_qty, 18);
  assert.equal((await stock('dal')).stock_qty, 4);
  console.log('✔ confirmation deducts stock atomically');

  await rejects(changeOrderStatus(orderId, 'CONFIRMED'), /Invalid status change: CONFIRMED → CONFIRMED/);
  await rejects(changeOrderStatus(orderId, 'DELIVERED'), /Invalid status change: CONFIRMED → DELIVERED/);
  console.log('✔ invalid transitions rejected');

  // Cancel after confirmation restores stock
  const second = await createOrder({ name: 'B', phone: '01811111111', address: 'Uttara, Dhaka', zoneId: 1, items: [{ slug: 'oil', qty: 3 }] });
  await changeOrderStatus(second.orderId, 'CONFIRMED');
  assert.equal((await stock('oil')).stock_qty, 15);
  await changeOrderStatus(second.orderId, 'CANCELLED');
  assert.equal((await stock('oil')).stock_qty, 18);
  await rejects(changeOrderStatus(second.orderId, 'CONFIRMED'), /CANCELLED → CONFIRMED/);
  console.log('✔ cancelling a confirmed order restores stock; cancelled is final');

  // Race: 18 in stock, two orders of 10 confirmed at the same time -> exactly one wins
  const a = await createOrder({ name: 'R1', phone: '01911111111', address: 'Race road 1', zoneId: 1, items: [{ slug: 'oil', qty: 10 }] });
  const b = await createOrder({ name: 'R2', phone: '01911111112', address: 'Race road 2', zoneId: 1, items: [{ slug: 'oil', qty: 10 }] });
  const results = await Promise.allSettled([changeOrderStatus(a.orderId, 'CONFIRMED'), changeOrderStatus(b.orderId, 'CONFIRMED')]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await stock('oil')).stock_qty, 8);
  console.log('✔ concurrent confirmations never oversell (one of two succeeded, stock 8)');

  // Same order confirmed twice concurrently -> deducted once
  const c = await createOrder({ name: 'R3', phone: '01911111113', address: 'Race road 3', zoneId: 1, items: [{ slug: 'oil', qty: 1 }] });
  await Promise.allSettled([changeOrderStatus(c.orderId, 'CONFIRMED'), changeOrderStatus(c.orderId, 'CONFIRMED')]);
  assert.equal((await stock('oil')).stock_qty, 7);
  console.log('✔ double-click confirm deducts once (row lock)');

  // Stock movements match the stock level for every product
  const drift = await db.query(
    `SELECT p.slug FROM products p LEFT JOIN stock_movements m ON m.product_id = p.id
      GROUP BY p.id HAVING p.stock_qty <> COALESCE(SUM(m.qty), 0)`);
  assert.equal(drift.length, 0, `stock_movements drift: ${JSON.stringify(drift)}`);
  console.log('✔ every stock change has a stock_movements row (ledger sums equal stock)');

  await rejects(adjustStock(oil, -100, 'too much'), /below zero/);
  await adjustStock(oil, -1, 'damaged');
  assert.equal((await stock('oil')).stock_qty, 6);
  console.log('✔ manual adjustment cannot go below zero');

  // Reports: only DELIVERED orders count
  await changeOrderStatus(orderId, 'SHIPPED');
  let s = await getSummary(today, today);
  assert.equal(s.revenue, 0);
  await changeOrderStatus(orderId, 'DELIVERED');
  const [cat] = await db.query<{ id: number }>(`INSERT INTO expense_categories (name) VALUES ('Ads') ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`);
  await db.query(`INSERT INTO expenses (category_id, amount, expense_date) VALUES ($1, 50, $2)`, [cat.id, today]);
  s = await getSummary(today, today);
  assert.deepEqual([s.revenue, s.cogs, s.grossProfit, s.expenses, s.netProfit], [920, 740, 180, 50, 130]);
  console.log('✔ dashboard: revenue 920, COGS 740, gross 180, expenses 50, net 130 (delivered only)');
  console.log('\nAll business-logic checks passed.');
}

main()
  .catch((error) => {
    console.error('✖', error);
    process.exitCode = 1;
  })
  .finally(closeDb);
