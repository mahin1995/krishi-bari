/**
 * Integration test of order / stock / purchase rules against a DISPOSABLE
 * local database. Refuses to run against anything but localhost.
 *   npx tsx --conditions=react-server scripts/test-business-logic.ts
 */
import './_env';
import assert from 'node:assert/strict';
import { closeDb, db, getDatabaseUrl } from '@/lib/db';
import { addExpense, deleteExpense } from '@/lib/services/catalog-admin';
import { adjustStock, deletePurchase, recordPurchase } from '@/lib/services/inventory';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { closeMonth, reopenMonth } from '@/lib/services/months';
import { addProductionCost, addProductionEntry, deleteProductionEntry, getProductionCosting, suggestedUnitCosts } from '@/lib/services/production';
import { createUser, updateUser } from '@/lib/services/users';
import { changeOrderStatus, createOrder } from '@/lib/services/orders';
import { getMonthlySeries, getSpendBreakdown, getSummary, dhakaToday } from '@/lib/services/reports';

const stock = async (slug: string) =>
  (await db.query<{ stock_qty: number; avg_cost_price: string }>('SELECT stock_qty, avg_cost_price FROM products WHERE slug = $1', [slug]))[0];
const pid = async (slug: string) => (await db.query<{ id: number }>('SELECT id FROM products WHERE slug = $1', [slug]))[0].id;
const rejects = async (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: Error) => re.test(e.message));

async function main() {
  assert.match(getDatabaseUrl(), /@(localhost|127\.0\.0\.1)/, 'test must run against a local database');
  await db.query(`TRUNCATE orders, order_items, purchases, purchase_items, stock_movements, vendors, expenses, production_entries, production_costs, month_closings, month_production_costs RESTART IDENTITY CASCADE`);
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
  await rejects(changeOrderStatus(orderId, 'CONFIRMED'), /স্টকে যথেষ্ট পণ্য নেই: সোনা মুগ ডাল/);
  assert.equal((await stock('oil')).stock_qty, 20, 'oil must not be deducted when dal is short');
  console.log('✔ insufficient stock rejects confirmation and rolls back other lines');

  await recordPurchase({ vendorId: vendor.id, purchaseDate: today, note: null, lines: [{ productId: dal, qty: 5, buyingPrice: 100 }] });
  await changeOrderStatus(orderId, 'CONFIRMED');
  assert.equal((await stock('oil')).stock_qty, 18);
  assert.equal((await stock('dal')).stock_qty, 4);
  console.log('✔ confirmation deducts stock atomically');

  await rejects(changeOrderStatus(orderId, 'CONFIRMED'), /নিশ্চিত → নিশ্চিত/);
  await rejects(changeOrderStatus(orderId, 'DELIVERED'), /নিশ্চিত → ডেলিভারি হয়েছে/);
  console.log('✔ invalid transitions rejected');

  // Cancel after confirmation restores stock
  const second = await createOrder({ name: 'B', phone: '01811111111', address: 'Uttara, Dhaka', zoneId: 1, items: [{ slug: 'oil', qty: 3 }] });
  await changeOrderStatus(second.orderId, 'CONFIRMED');
  assert.equal((await stock('oil')).stock_qty, 15);
  await changeOrderStatus(second.orderId, 'CANCELLED');
  assert.equal((await stock('oil')).stock_qty, 18);
  await rejects(changeOrderStatus(second.orderId, 'CONFIRMED'), /বাতিল → নিশ্চিত/);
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

  await rejects(adjustStock(oil, -100, 'too much'), /শূন্যের নিচে/);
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

  // ------------------------------------------------------------ v2: users and roles
  await db.query(`DELETE FROM admin_users WHERE username LIKE '%@test.local'`);
  await createUser({ name: 'মালিক', username: 'owner@test.local', password: 'owner-password-1', role: 'OWNER' });
  await createUser({ name: 'ম্যানেজার', username: 'manager@test.local', password: 'manager-password-1', role: 'MANAGER' });
  const userId = async (username: string) => (await db.query<{ id: number }>('SELECT id FROM admin_users WHERE username = $1', [username]))[0].id;
  const owner = await userId('owner@test.local'), manager = await userId('manager@test.local');
  await rejects(updateUser(owner, { name: 'মালিক', username: 'owner@test.local', role: 'MANAGER', active: true }, owner), /নিজের ভূমিকা/);
  await db.query(`UPDATE admin_users SET active = FALSE WHERE role = 'OWNER' AND id <> $1`, [owner]);
  await rejects(updateUser(owner, { name: 'মালিক', username: 'owner@test.local', role: 'MANAGER', active: true }, manager), /অন্তত একজন সক্রিয় মালিক/);
  await updateUser(manager, { name: 'ম্যানেজার', username: 'manager@test.local', role: 'STAFF', active: true }, owner);
  await rejects(createUser({ name: 'আরেকজন', username: 'MANAGER@test.local', password: 'another-pass-1', role: 'STAFF' }), /ইউজারনেম আগে থেকেই আছে/);
  await rejects(updateUser(manager, { name: 'ম্যানেজার', username: 'owner@test.local', role: 'STAFF', active: true }, owner), /ইউজারনেম আগে থেকেই আছে/);
  await db.query(`UPDATE admin_users SET active = TRUE WHERE username NOT LIKE '%@test.local'`);
  console.log('✔ roles: cannot change own role; the last active owner cannot be removed');

  // ------------------------------------------------------------ v2: purchase soft delete reverses stock + avg cost
  const before = await stock('oil');
  const pId = await recordPurchase({ vendorId: vendor.id, purchaseDate: today, note: null, lines: [{ productId: oil, qty: 10, buyingPrice: 400 }] }, owner);
  const mid = await stock('oil');
  assert.equal(mid.stock_qty, before.stock_qty + 10);
  await deletePurchase(pId, 'ভুল এন্ট্রি', owner);
  assert.deepEqual(await stock('oil'), before);
  assert.equal((await getSpendBreakdown(today, today)).filter((r) => r.kind === 'PURCHASE' && r.label.includes('তেল') && r.amount === 4000).length, 0);
  await rejects(deletePurchase(pId, 'আবার', owner), /আগেই মুছে ফেলা/);
  console.log(`✔ deleting a purchase restores stock and average cost exactly (${before.stock_qty} @ ${before.avg_cost_price})`);

  const dalPurchase = await recordPurchase({ vendorId: vendor.id, purchaseDate: today, note: null, lines: [{ productId: dal, qty: 3, buyingPrice: 100 }] }, owner);
  await adjustStock(dal, -(await stock('dal')).stock_qty, 'বিক্রি/নষ্ট');
  await rejects(deletePurchase(dalPurchase, 'ভুল', owner), /স্টকে যথেষ্ট পরিমাণ নেই/);
  console.log('✔ a purchase whose stock is already gone cannot be deleted');

  // Positive adjustment without a cost keeps the average; with a cost it is weighted in
  await adjustStock(oil, 4, 'গণনায় বেশি পাওয়া গেছে');
  assert.equal((await stock('oil')).avg_cost_price, before.avg_cost_price);
  console.log('✔ adding stock by adjustment no longer dilutes the average cost');

  // ------------------------------------------------------------ v2: expense soft delete
  await addExpense({ categoryId: cat.id, amount: 70, note: null, date: today }, owner);
  assert.equal((await getSummary(today, today)).expenses, 120);
  const [lastExpense] = await db.query<{ id: number }>('SELECT max(id) AS id FROM expenses');
  await deleteExpense(lastExpense.id, 'দুইবার লেখা হয়েছে', owner);
  assert.equal((await getSummary(today, today)).expenses, 50);
  console.log('✔ a soft-deleted expense stays on record but leaves the reports');

  // ------------------------------------------------------------ v2: production, monthly pool cost, month close
  const [y, m] = currentMonth().split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const day = `${prev}-10`;
  const mushroom = await pid('mushroom'), honey = await pid('honey');
  await db.query('UPDATE products SET stock_qty = 0, avg_cost_price = 0 WHERE id = ANY($1::int[])', [[mushroom, honey]]);
  await db.query('DELETE FROM stock_movements WHERE product_id = ANY($1::int[])', [[mushroom, honey]]);
  await addProductionEntry({ productId: mushroom, date: day, qty: 100, unitCost: 50, note: null }, owner);
  const honeyEntry = await addProductionEntry({ productId: honey, date: day, qty: 50, unitCost: 0, note: null }, owner);
  assert.deepEqual(await stock('mushroom'), { stock_qty: 100, avg_cost_price: '50.00' });
  const pcat = async (name: string) => (await db.query<{ id: number }>('SELECT id FROM production_cost_categories WHERE name = $1', [name]))[0].id;
  await addProductionCost({ date: day, productId: mushroom, categoryId: await pcat('বীজ / স্পন'), amount: 3000, note: null }, owner);
  await addProductionCost({ date: day, productId: mushroom, categoryId: await pcat('শ্রমিক মজুরি'), amount: 2000, note: null }, owner);
  await addProductionCost({ date: day, productId: null, categoryId: await pcat('বিদ্যুৎ ও পানি'), amount: 1000, note: null }, owner);

  const costing = await getProductionCosting(prev);
  const mc = costing.products.find((p) => p.productId === mushroom)!, hc = costing.products.find((p) => p.productId === honey)!;
  assert.deepEqual([mc.actualCost, mc.actualUnitCost, mc.sharedCost], [5666.67, 56.67, 666.67]);
  assert.deepEqual([hc.actualCost, hc.actualUnitCost], [333.33, 6.67]);
  assert.deepEqual(mc.perUnitByCategory.map((c) => [c.category, c.perUnit]), [['বীজ / স্পন', 30], ['শ্রমিক মজুরি', 20], ['বিদ্যুৎ ও পানি', 6.67]]);
  console.log('✔ monthly pool: mushroom 5666.67 / 100 = 56.67 per unit (spawn 30, labour 20, shared power 6.67)');

  const { from, to } = monthBounds(prev);
  const ps = await getSummary(from, to);
  assert.deepEqual([ps.productionCost, ps.productionAbsorbed, ps.productionAdjustment], [6000, 5000, 1000]);
  console.log('✔ production adjustment = actual 6000 − estimated in stock 5000 = 1000 (charged to the month)');

  await rejects(closeMonth(currentMonth(), owner), /চলতি বা ভবিষ্যতের/);
  await closeMonth(prev, owner);
  await rejects(closeMonth(prev, owner), /আগেই বন্ধ/);
  await rejects(addExpense({ categoryId: cat.id, amount: 10, note: null, date: day }, owner), /বন্ধ করা হয়েছে/);
  await rejects(deleteProductionEntry(honeyEntry, 'ভুল', owner), /বন্ধ করা হয়েছে/);
  await rejects(recordPurchase({ vendorId: vendor.id, purchaseDate: day, note: null, lines: [{ productId: oil, qty: 1, buyingPrice: 1 }] }, owner), /বন্ধ করা হয়েছে/);
  assert.equal((await suggestedUnitCosts()).get(mushroom), 56.67);
  const series = await getMonthlySeries(currentMonth(), 3);
  assert.equal(series.find((r) => r.month === prev)?.closed, true);
  console.log("✔ month close locks the month and sets next month's estimate to the actual 56.67");

  await reopenMonth(prev, owner);
  assert.equal((await suggestedUnitCosts()).get(mushroom), 50);
  await deleteProductionEntry(honeyEntry, 'ভুল পণ্য বেছে নেওয়া হয়েছিল', owner);
  assert.equal((await stock('honey')).stock_qty, 0);
  console.log('✔ reopening unlocks the month; deleting a production entry takes its stock back out');

  const drift2 = await db.query(
    `SELECT p.slug FROM products p LEFT JOIN stock_movements m ON m.product_id = p.id
      GROUP BY p.id HAVING p.stock_qty <> COALESCE(SUM(m.qty), 0)`);
  assert.equal(drift2.length, 0, `stock_movements drift: ${JSON.stringify(drift2)}`);
  console.log('✔ ledger still equals stock after deletes, production and adjustments');
  console.log('\nAll business-logic checks passed.');
}

main()
  .catch((error) => {
    console.error('✖', error);
    process.exitCode = 1;
  })
  .finally(closeDb);
