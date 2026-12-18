import 'server-only';
import { db, num, numOrNull, UserFacingError, withTransaction } from '@/lib/db';
import { assertMonthOpen } from './month-lock';

// ---- Categories ----
export const listCategories = () =>
  db.query<{ id: number; name: string; slug: string; active: boolean; sort_order: number }>(
    'SELECT id, name, slug, active, sort_order FROM categories ORDER BY sort_order, id',
  );

export async function saveCategory(id: number | null, d: { name: string; slug: string; active: boolean; sortOrder: number }) {
  if (id === null) {
    await db.query('INSERT INTO categories (name, slug, active, sort_order) VALUES ($1, $2, $3, $4)', [d.name, d.slug, d.active, d.sortOrder]);
  } else {
    const rows = await db.query('UPDATE categories SET name=$2, slug=$3, active=$4, sort_order=$5 WHERE id=$1 RETURNING id', [id, d.name, d.slug, d.active, d.sortOrder]);
    if (!rows.length) throw new UserFacingError('ক্যাটাগরি পাওয়া যায়নি');
  }
}

// ---- Delivery zones ----
export async function listZones() {
  const rows = await db.query<Record<string, unknown>>(
    'SELECT id, name, charge, free_delivery_above, active, sort_order FROM delivery_zones ORDER BY sort_order, id',
  );
  return rows.map((r) => ({
    id: r.id as number, name: r.name as string, charge: num(r.charge), freeDeliveryAbove: numOrNull(r.free_delivery_above),
    active: r.active as boolean, sortOrder: r.sort_order as number,
  }));
}

export async function saveZone(id: number | null, d: { name: string; charge: number; freeDeliveryAbove: number | null; active: boolean; sortOrder: number }) {
  const values = [d.name, d.charge, d.freeDeliveryAbove, d.active, d.sortOrder];
  if (id === null) {
    await db.query('INSERT INTO delivery_zones (name, charge, free_delivery_above, active, sort_order) VALUES ($1,$2,$3,$4,$5)', values);
  } else {
    const rows = await db.query('UPDATE delivery_zones SET name=$2, charge=$3, free_delivery_above=$4, active=$5, sort_order=$6 WHERE id=$1 RETURNING id', [id, ...values]);
    if (!rows.length) throw new UserFacingError('ডেলিভারি এলাকা পাওয়া যায়নি');
  }
}

// ---- Vendors ----
export const listVendors = async () =>
  (await db.query<{ id: number; name: string; phone: string | null; address: string | null; note: string | null; opening_due: string; purchases: number }>(
    `SELECT v.id, v.name, v.phone, v.address, v.note, v.opening_due,
            ((SELECT count(*) FROM purchases p WHERE p.vendor_id = v.id)
             + (SELECT count(*) FROM wholesale_sales ws WHERE ws.vendor_id = v.id)
             + (SELECT count(*) FROM vendor_payments vp WHERE vp.vendor_id = v.id))::int AS purchases
       FROM vendors v ORDER BY v.name`,
  )).map(({ opening_due, ...v }) => ({ ...v, openingDue: num(opening_due) }));

export async function saveVendor(id: number | null, d: { name: string; phone: string | null; address: string | null; note: string | null; openingDue: number }) {
  const values = [d.name, d.phone, d.address, d.note, d.openingDue];
  if (id === null) {
    await db.query('INSERT INTO vendors (name, phone, address, note, opening_due) VALUES ($1,$2,$3,$4,$5)', values);
  } else {
    const rows = await db.query('UPDATE vendors SET name=$2, phone=$3, address=$4, note=$5, opening_due=$6 WHERE id=$1 RETURNING id', [id, ...values]);
    if (!rows.length) throw new UserFacingError('সরবরাহকারী পাওয়া যায়নি');
  }
}

export async function deleteVendor(id: number) {
  await db.query('DELETE FROM vendors WHERE id = $1', [id]); // FK blocks vendors with purchases
}

// ---- Expenses ----
export const listExpenseCategories = () =>
  db.query<{ id: number; name: string; used: number }>(
    `SELECT c.id, c.name, count(e.id)::int AS used FROM expense_categories c
       LEFT JOIN expenses e ON e.category_id = c.id GROUP BY c.id ORDER BY c.name`,
  );

export async function saveExpenseCategory(id: number | null, name: string) {
  if (id === null) await db.query('INSERT INTO expense_categories (name) VALUES ($1)', [name]);
  else await db.query('UPDATE expense_categories SET name = $2 WHERE id = $1', [id, name]);
}

export const deleteExpenseCategory = (id: number) => db.query('DELETE FROM expense_categories WHERE id = $1', [id]);

export async function listExpenses(from: string, to: string, includeDeleted = false) {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT e.id, e.amount, e.note, e.expense_date::text AS expense_date, c.name AS category,
            e.deleted_at, e.delete_reason, u.name AS created_by, du.name AS deleted_by
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
       LEFT JOIN admin_users u ON u.id = e.created_by LEFT JOIN admin_users du ON du.id = e.deleted_by
      WHERE e.expense_date BETWEEN $1::date AND $2::date AND ($3 OR e.deleted_at IS NULL)
      ORDER BY e.expense_date DESC, e.id DESC`,
    [from, to, includeDeleted],
  );
  return rows.map((r) => ({
    id: r.id as number, amount: num(r.amount), note: r.note as string | null, date: r.expense_date as string, category: r.category as string,
    createdBy: (r.created_by as string | null) ?? '', deleted: r.deleted_at !== null,
    deleteReason: r.delete_reason as string | null, deletedBy: (r.deleted_by as string | null) ?? '',
  }));
}

export async function addExpense(d: { categoryId: number; amount: number; note: string | null; date: string }, userId: number | null = null) {
  await withTransaction(async (tx) => {
    await assertMonthOpen(tx, d.date);
    await tx.query('INSERT INTO expenses (category_id, amount, note, expense_date, created_by) VALUES ($1, $2, $3, $4, $5)', [d.categoryId, d.amount, d.note, d.date, userId]);
  });
}

/** Soft delete: the expense stays on record (who/why) but no longer counts in reports. */
export async function deleteExpense(id: number, reason: string, userId: number) {
  await withTransaction(async (tx) => {
    const [row] = await tx.query<{ expense_date: string }>('SELECT expense_date::text FROM expenses WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!row) throw new UserFacingError('খরচটি পাওয়া যায়নি বা আগেই মুছে ফেলা হয়েছে।');
    await assertMonthOpen(tx, row.expense_date);
    await tx.query('UPDATE expenses SET deleted_at = now(), deleted_by = $2, delete_reason = $3 WHERE id = $1', [id, userId, reason]);
  });
}
