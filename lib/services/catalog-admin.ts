import 'server-only';
import { db, num, numOrNull, UserFacingError } from '@/lib/db';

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
    if (!rows.length) throw new UserFacingError('Category not found');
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
    if (!rows.length) throw new UserFacingError('Zone not found');
  }
}

// ---- Vendors ----
export const listVendors = () =>
  db.query<{ id: number; name: string; phone: string | null; address: string | null; note: string | null; purchases: number }>(
    `SELECT v.id, v.name, v.phone, v.address, v.note, count(p.id)::int AS purchases
       FROM vendors v LEFT JOIN purchases p ON p.vendor_id = v.id
      GROUP BY v.id ORDER BY v.name`,
  );

export async function saveVendor(id: number | null, d: { name: string; phone: string | null; address: string | null; note: string | null }) {
  const values = [d.name, d.phone, d.address, d.note];
  if (id === null) {
    await db.query('INSERT INTO vendors (name, phone, address, note) VALUES ($1,$2,$3,$4)', values);
  } else {
    const rows = await db.query('UPDATE vendors SET name=$2, phone=$3, address=$4, note=$5 WHERE id=$1 RETURNING id', [id, ...values]);
    if (!rows.length) throw new UserFacingError('Vendor not found');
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

export async function listExpenses(from: string, to: string) {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT e.id, e.amount, e.note, e.expense_date::text AS expense_date, c.name AS category
       FROM expenses e JOIN expense_categories c ON c.id = e.category_id
      WHERE e.expense_date BETWEEN $1::date AND $2::date
      ORDER BY e.expense_date DESC, e.id DESC`,
    [from, to],
  );
  return rows.map((r) => ({ id: r.id as number, amount: num(r.amount), note: r.note as string | null, date: r.expense_date as string, category: r.category as string }));
}

export const addExpense = (d: { categoryId: number; amount: number; note: string | null; date: string }) =>
  db.query('INSERT INTO expenses (category_id, amount, note, expense_date) VALUES ($1, $2, $3, $4)', [d.categoryId, d.amount, d.note, d.date]);

export const deleteExpense = (id: number) => db.query('DELETE FROM expenses WHERE id = $1', [id]);
