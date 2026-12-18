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
import { addCashEntry, getCashBalance, getCashBook } from '@/lib/services/cash';
import { deleteVendorPayment, getPayables, getVendorLedger, recordVendorPayment } from '@/lib/services/payables';
import { createRefund, deleteRefund } from '@/lib/services/refunds';
import { deleteDamage, recordDamage, recordWholesale } from '@/lib/services/stock-out';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { closeMonth, reopenMonth } from '@/lib/services/months';
import { addProductionCost, addProductionEntry, deleteProductionEntry, getProductionCosting, suggestedUnitCosts } from '@/lib/services/production';
import { createUser, updateUser } from '@/lib/services/users';
import { changeOrderStatus, createOrder } from '@/lib/services/orders';
import { getInventory, getMonthlySeries, getSpendBreakdown, getSummary, dhakaToday } from '@/lib/services/reports';

const stock = async (slug: string) =>
  (await db.query<{ stock_qty: number; avg_cost_price: string }>('SELECT stock_qty, avg_cost_price FROM products WHERE slug = $1', [slug]))[0];
const pid = async (slug: string) => (await db.query<{ id: number }>('SELECT id FROM products WHERE slug = $1', [slug]))[0].id;
const rejects = async (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e: Error) => re.test(e.message));

async function main() {
  assert.match(getDatabaseUrl(), /@(localhost|127\.0\.0\.1)/, 'test must run against a local database');
  await db.query(`TRUNCATE orders, order_items, purchases, purchase_items, stock_movements, vendors, expenses, production_entries, production_costs, month_closings, month_production_costs, refunds, refund_items, stock_damages, wholesale_sales, wholesale_sale_items, cash_entries, vendor_payments, promos, coupons RESTART IDENTITY CASCADE`);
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

  const booked = async (productId: number) => (await getInventory()).find((i) => i.id === productId)!.booked;

  // Confirmation books stock (must be available) but does not take it out
  await rejects(changeOrderStatus(orderId, 'CONFIRMED'), /স্টকে যথেষ্ট পণ্য নেই.*সোনা মুগ ডাল/);
  await recordPurchase({ vendorId: vendor.id, purchaseDate: today, note: null, lines: [{ productId: dal, qty: 5, buyingPrice: 100 }] });
  await changeOrderStatus(orderId, 'CONFIRMED');
  assert.deepEqual([(await stock('oil')).stock_qty, (await stock('dal')).stock_qty, await booked(oil)], [20, 5, 2]);
  console.log('✔ confirming checks stock and books it; stock only leaves on delivery');

  await rejects(changeOrderStatus(orderId, 'CONFIRMED'), /নিশ্চিত → নিশ্চিত/);
  await rejects(changeOrderStatus(orderId, 'DELIVERED'), /নিশ্চিত → ডেলিভারি হয়েছে/);
  console.log('✔ invalid transitions rejected');

  const second = await createOrder({ name: 'B', phone: '01811111111', address: 'Uttara, Dhaka', zoneId: 1, items: [{ slug: 'oil', qty: 3 }] });
  await changeOrderStatus(second.orderId, 'CONFIRMED');
  await changeOrderStatus(second.orderId, 'CANCELLED');
  assert.deepEqual([(await stock('oil')).stock_qty, await booked(oil)], [20, 2]);
  await rejects(changeOrderStatus(second.orderId, 'CONFIRMED'), /বাতিল → নিশ্চিত/);
  console.log('✔ cancelling a confirmed order frees the booking; cancelled is final');

  // Race: 18 available, two orders of 10 confirmed at the same time -> exactly one wins
  const a = await createOrder({ name: 'R1', phone: '01911111111', address: 'Race road 1', zoneId: 1, items: [{ slug: 'oil', qty: 10 }] });
  const b = await createOrder({ name: 'R2', phone: '01911111112', address: 'Race road 2', zoneId: 1, items: [{ slug: 'oil', qty: 10 }] });
  const results = await Promise.allSettled([changeOrderStatus(a.orderId, 'CONFIRMED'), changeOrderStatus(b.orderId, 'CONFIRMED')]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const winner = results[0].status === 'fulfilled' ? a.orderId : b.orderId;
  const c = await createOrder({ name: 'R3', phone: '01911111113', address: 'Race road 3', zoneId: 1, items: [{ slug: 'oil', qty: 1 }] });
  await Promise.allSettled([changeOrderStatus(c.orderId, 'CONFIRMED'), changeOrderStatus(c.orderId, 'CONFIRMED')]);
  assert.deepEqual([(await stock('oil')).stock_qty, await booked(oil)], [20, 13]);
  console.log('✔ concurrent confirmations never overbook (20 in stock, 13 booked)');

  // ------------------------------------------------------------ v3: wholesale, damage, count correction
  const owner0 = (await db.query<{ id: number }>("SELECT id FROM admin_users WHERE role = 'OWNER' ORDER BY id LIMIT 1"))[0].id;
  await rejects(recordWholesale({ vendorId: vendor.id, date: today, note: null, lines: [{ productId: oil, qty: 8, unitPrice: 350 }] }, owner0), /অন্য নিশ্চিত অর্ডারের/);
  const wsId = await recordWholesale({ vendorId: vendor.id, date: today, note: null, lines: [{ productId: oil, qty: 5, unitPrice: 350 }] }, owner0);
  assert.equal((await stock('oil')).stock_qty, 15);
  assert.equal((await db.query<{ unit_cost: string }>('SELECT unit_cost FROM wholesale_sale_items WHERE sale_id = $1', [wsId]))[0].unit_cost, '320.00');
  console.log('✔ wholesale cannot sell units booked for online orders; sells 5 at cost 320');

  await changeOrderStatus(winner, 'CANCELLED');
  await changeOrderStatus(c.orderId, 'SHIPPED');
  await changeOrderStatus(c.orderId, 'CANCELLED');
  assert.deepEqual([(await stock('oil')).stock_qty, await booked(oil)], [15, 2]);
  console.log('✔ a shipped order can be cancelled (courier return); stock never left');

  const dmg = await recordDamage({ productId: oil, qty: 1, date: today, reason: 'বোতল ভেঙে গেছে' }, owner0);
  assert.equal((await stock('oil')).stock_qty, 14);
  await rejects(recordDamage({ productId: oil, qty: 100, date: today, reason: 'অনেক' }, owner0), /স্টকে যথেষ্ট পণ্য নেই/);
  await deleteDamage(dmg, 'ভুল এন্ট্রি', owner0);
  assert.deepEqual(await stock('oil'), { stock_qty: 15, avg_cost_price: '320.00' });
  await recordDamage({ productId: oil, qty: 1, date: today, reason: 'বোতল ভেঙে গেছে' }, owner0);
  await rejects(adjustStock(oil, -100, 'too much'), /শূন্যের নিচে/);
  await adjustStock(oil, -1, 'গণনায় কম');
  assert.equal((await stock('oil')).stock_qty, 13);
  console.log('✔ damage takes stock out at average cost (delete puts it back); count correction has no price');

  // ------------------------------------------------------------ v3: coupons
  await db.query(`INSERT INTO coupons (code, kind, value, min_order, max_discount, usage_limit) VALUES ('TEST10', 'PERCENT', 10, 500, 100, 1), ('FLAT50', 'FIXED', 50, 1000, NULL, NULL)`);
  const e = await createOrder({ name: 'Coupon', phone: '01711111119', address: 'Dhanmondi, Dhaka', zoneId: 2, items: [{ slug: 'oil', qty: 2 }], coupon: ' test10 ' });
  assert.deepEqual([e.discount, e.total], [78, 2 * 390 - 78 + 130]);
  await rejects(createOrder({ name: 'X', phone: '01711111118', address: 'Dhanmondi, Dhaka', zoneId: 2, items: [{ slug: 'oil', qty: 2 }], coupon: 'TEST10' }), /ব্যবহার সীমা/);
  await rejects(createOrder({ name: 'X', phone: '01711111118', address: 'Dhanmondi, Dhaka', zoneId: 2, items: [{ slug: 'oil', qty: 1 }], coupon: 'FLAT50' }), /অন্তত/);
  await rejects(createOrder({ name: 'X', phone: '01711111118', address: 'Dhanmondi, Dhaka', zoneId: 2, items: [{ slug: 'oil', qty: 1 }], coupon: 'NOPE' }), /সঠিক নয়/);
  console.log('✔ coupon: 10% of 780 = 78 off; usage limit, minimum order and unknown codes rejected');

  // ------------------------------------------------------------ delivery: stock leaves, reports
  await changeOrderStatus(orderId, 'SHIPPED');
  let s = await getSummary(today, today);
  assert.equal(s.sales, 0);
  await changeOrderStatus(orderId, 'DELIVERED');
  assert.deepEqual([(await stock('oil')).stock_qty, (await stock('dal')).stock_qty, await booked(oil)], [11, 4, 0]);
  for (const st of ['CONFIRMED', 'SHIPPED', 'DELIVERED'] as const) await changeOrderStatus(e.orderId, st);
  assert.equal((await stock('oil')).stock_qty, 9);
  console.log('✔ delivery takes the stock out (oil 9, dal 4)');

  // An order confirmed under the old rule (stock already out) is not deducted again
  const legacy = await createOrder({ name: 'Old', phone: '01711111117', address: 'Old flow road', zoneId: 1, items: [{ slug: 'oil', qty: 1 }] });
  await db.query(`UPDATE orders SET status = 'CONFIRMED', stock_deducted = TRUE WHERE id = $1`, [legacy.orderId]);
  await db.query(`UPDATE products SET stock_qty = stock_qty - 1 WHERE id = $1`, [oil]);
  await db.query(`INSERT INTO stock_movements (product_id, type, qty, ref_type, ref_id) VALUES ($1, 'OUT', -1, 'ORDER', $2)`, [oil, legacy.orderId]);
  await changeOrderStatus(legacy.orderId, 'CANCELLED');
  assert.equal((await stock('oil')).stock_qty, 9);
  console.log('✔ an order whose stock left under the old rule is put back on cancel, never taken twice');

  const [cat] = await db.query<{ id: number }>(`INSERT INTO expense_categories (name) VALUES ('Ads') ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`);
  await db.query(`INSERT INTO expenses (category_id, amount, expense_date) VALUES ($1, 50, $2)`, [cat.id, today]);
  s = await getSummary(today, today);
  // sales 920 + 780, discount 78, wholesale 1750 -> revenue 3372; COGS 740 + 640 + 1600 = 2980; damage 320; expenses 50
  assert.deepEqual([s.sales, s.discount, s.wholesale, s.revenue, s.cogs, s.grossProfit, s.damage, s.expenses, s.netProfit], [1700, 78, 1750, 3372, 2980, 392, 320, 50, 22]);
  console.log('✔ report: revenue 3372 (sales − discount + wholesale), COGS 2980, gross 392, damage 320, expenses 50, net 22');

  // ------------------------------------------------------------ v3: refunds
  await rejects(createRefund({ orderId: second.orderId, date: today, amount: 10, reason: 'ফেরত', lines: [] }, owner0), /শুধু ডেলিভারি হওয়া/);
  const refundId = await createRefund({ orderId: e.orderId, date: today, amount: 500, reason: 'একটা বোতল ফুটো', lines: [{ productId: oil, qty: 1, restock: true }, { productId: oil, qty: 1, restock: false }] }, owner0);
  assert.equal((await stock('oil')).stock_qty, 10);
  await rejects(createRefund({ orderId: e.orderId, date: today, amount: 400, reason: 'আরও', lines: [] }, owner0), /সর্বোচ্চ ৳332/);
  await rejects(createRefund({ orderId: e.orderId, date: today, amount: 0, reason: 'আরও', lines: [{ productId: oil, qty: 1, restock: true }] }, owner0), /সর্বোচ্চ 0টি/);
  s = await getSummary(today, today);
  assert.deepEqual([s.refunds, s.revenue, s.restockedCost, s.cogs, s.netProfit], [500, 2872, 320, 2660, -158]);
  console.log('✔ partial refund: ৳500 back, 1 good bottle to stock, 1 damaged; limits enforced; report net −158');

  // ------------------------------------------------------------ v3: cash book
  await addCashEntry({ date: today, direction: 'IN', amount: 10000, note: 'মালিকের জমা' }, owner0);
  // in: orders 1050 + 832, wholesale 1750, deposit 10000; out: purchases 6900, expense 50, refund 500
  const book = await getCashBook(currentMonth());
  assert.deepEqual([book.openingBalance, book.cashIn, book.cashOut, book.closingBalance], [0, 13632, 7450, 6182]);
  await deleteRefund(refundId, 'ভুল রিফান্ড', owner0);
  assert.equal((await stock('oil')).stock_qty, 9);
  assert.equal(await getCashBalance(), 6682);
  console.log('✔ cash book: in 13632, out 7450, balance 6182; deleting the refund returns ৳500 and takes the bottle back out');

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
  const after = await stock('oil');
  // Average cost is stored to the paisa, so undoing a purchase can be 1 paisa off.
  assert.equal(after.stock_qty, before.stock_qty);
  assert.ok(Math.abs(Number(after.avg_cost_price) - Number(before.avg_cost_price)) <= 0.01, `${after.avg_cost_price} vs ${before.avg_cost_price}`);
  assert.equal((await getSpendBreakdown(today, today)).filter((r) => r.kind === 'PURCHASE' && r.label.includes('তেল') && r.amount === 4000).length, 0);
  await rejects(deletePurchase(pId, 'আবার', owner), /আগেই মুছে ফেলা/);
  console.log(`✔ deleting a purchase restores stock and average cost (${before.stock_qty} @ ${before.avg_cost_price}, within 1 paisa)`);

  const dalPurchase = await recordPurchase({ vendorId: vendor.id, purchaseDate: today, note: null, lines: [{ productId: dal, qty: 3, buyingPrice: 100 }] }, owner);
  await adjustStock(dal, -(await stock('dal')).stock_qty, 'বিক্রি/নষ্ট');
  await rejects(deletePurchase(dalPurchase, 'ভুল', owner), /স্টকে যথেষ্ট পরিমাণ নেই/);
  console.log('✔ a purchase whose stock is already gone cannot be deleted');

  // Positive adjustment without a cost keeps the average; with a cost it is weighted in
  await adjustStock(oil, 4, 'গণনায় বেশি পাওয়া গেছে');
  assert.equal((await stock('oil')).avg_cost_price, after.avg_cost_price);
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
  await rejects(recordDamage({ productId: mushroom, qty: 1, date: day, reason: 'পচে গেছে' }, owner), /বন্ধ করা হয়েছে/);
  await rejects(addCashEntry({ date: day, direction: 'OUT', amount: 10, note: 'চা' }, owner), /বন্ধ করা হয়েছে/);
  await rejects(recordWholesale({ vendorId: vendor.id, date: day, note: null, lines: [{ productId: mushroom, qty: 1, unitPrice: 100 }] }, owner), /বন্ধ করা হয়েছে/);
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

  // ------------------------------------------------------------ v4: supplier dues
  const [supplier] = await db.query<{ id: number }>(`INSERT INTO vendors (name, opening_due) VALUES ('বাকির সরবরাহকারী', 200) RETURNING id`);
  const dueOf = async () => (await getPayables()).find((p) => p.vendorId === supplier.id)!.due;
  assert.equal(await dueOf(), 200);
  const cash0 = await getCashBalance();
  const creditBill = await recordPurchase({ vendorId: supplier.id, purchaseDate: today, note: null, lines: [{ productId: oil, qty: 5, buyingPrice: 200 }], paidAmount: 400 }, owner);
  assert.deepEqual([await dueOf(), await getCashBalance()], [800, cash0 - 400]);
  await rejects(recordPurchase({ vendorId: supplier.id, purchaseDate: today, note: null, lines: [{ productId: oil, qty: 1, buyingPrice: 100 }], paidAmount: 101 }, owner), /বিলের মোট/);
  console.log('✔ purchase of 1000 with 400 paid: due 200 + 600 = 800, cash −400 only');

  const pay = await recordVendorPayment({ vendorId: supplier.id, date: today, amount: 500, method: 'BANK', purchaseId: creditBill, note: null }, owner);
  assert.deepEqual([pay.due, await dueOf(), await getCashBalance()], [300, 300, cash0 - 900]);
  const advance = await recordVendorPayment({ vendorId: supplier.id, date: today, amount: 350, method: 'CASH', purchaseId: null, note: null }, owner);
  assert.equal(advance.due, -50);
  await rejects(recordVendorPayment({ vendorId: supplier.id, date: today, amount: 1, method: 'CASH', purchaseId: pId, note: null }, owner), /এই সরবরাহকারীর নয়|মুছে ফেলা/);
  await deleteVendorPayment(advance.id, 'ভুল', owner);
  await rejects(deleteVendorPayment(advance.id, 'আবার', owner), /আগেই মুছে ফেলা/);
  assert.deepEqual([await dueOf(), await getCashBalance()], [300, cash0 - 900]);
  const ledger = (await getVendorLedger(supplier.id))!;
  assert.deepEqual([ledger.purchased, ledger.paid, ledger.due, ledger.entries.at(-1)!.deleted], [1000, 900, 300, true]);
  const book2 = await getCashBook(currentMonth());
  assert.ok(book2.entries.some((e) => e.kind === 'VENDOR_PAYMENT' && e.amount === -500));
  console.log('✔ payments: 500 by bank → due 300, cash −500; overpaying shows an advance; deleting restores due and cash');

  await closeMonth(prev, owner);
  await rejects(recordVendorPayment({ vendorId: supplier.id, date: day, amount: 10, method: 'CASH', purchaseId: null, note: null }, owner), /বন্ধ করা হয়েছে/);
  await reopenMonth(prev, owner);
  const [badPaid] = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM purchases WHERE paid_amount > total_amount OR paid_amount < 0');
  assert.equal(badPaid.n, 0);
  console.log('✔ a closed month refuses supplier payments; paid amounts stay within each bill');
  console.log('\nAll business-logic checks passed.');
}

main()
  .catch((error) => {
    console.error('✖', error);
    process.exitCode = 1;
  })
  .finally(closeDb);
