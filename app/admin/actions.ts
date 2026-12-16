'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { adminAction, type ActionState } from '@/lib/admin/action';
import { bool, str, zDate, zId, zMoney } from '@/lib/admin/form';
import { isPasswordHash, verifyPassword } from '@/lib/auth/password';
import { endSession, startSession } from '@/lib/auth/session';
import { db } from '@/lib/db';
import { catalogChanged } from '@/lib/revalidate';
import * as catalog from '@/lib/services/catalog-admin';
import { adjustStock, recordPurchase } from '@/lib/services/inventory';
import { changeOrderStatus, ORDER_STATUSES } from '@/lib/services/orders';
import * as products from '@/lib/services/products-admin';

const idFrom = (fd: FormData, key = 'id') => zId.parse(fd.get(key));
const optionalId = (fd: FormData) => (str(fd, 'id') ? idFrom(fd) : null);

// ---------------------------------------------------------------- auth
/** Turns a login-time failure into a message that names the setup problem (never a secret). */
function loginSetupError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string }).code;
  if (message.includes('DATABASE_URL is not set')) {
    return 'Server setup: no database URL found for this deployment (looked for DATABASE_URL, *_DATABASE_URL, POSTGRES_URL). Add one in Vercel → Settings → Environment Variables (Production), then redeploy.';
  }
  if (code === '42P01') return 'Server setup: the admin_users table does not exist in this database. Run db/schema.sql on it, then create the admin.';
  if (code === '28P01' || code === '28000') return 'Server setup: the database rejected the user/password in DATABASE_URL.';
  if (code === '3D000') return 'Server setup: the database named in DATABASE_URL does not exist.';
  return 'Server setup: could not reach the database. Check DATABASE_URL and the Vercel function logs ("[admin] login failed").';
}

export async function login(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = z.object({ email: z.email(), password: z.string().min(1).max(200) })
    .safeParse({ email: str(fd, 'email')?.toLowerCase(), password: fd.get('password') });
  if (!parsed.success) return { ok: false, error: 'Invalid email or password' };

  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    return { ok: false, error: 'Server setup: SESSION_SECRET is missing or shorter than 32 characters. Add it in Vercel → Settings → Environment Variables, then redeploy.' };
  }

  let row: { id: number; email: string; password_hash: string } | undefined;
  try {
    [row] = await db.query<{ id: number; email: string; password_hash: string }>(
      'SELECT id, email, password_hash FROM admin_users WHERE email = $1', [parsed.data.email],
    );
  } catch (error) {
    console.error('[admin] login failed', error);
    return { ok: false, error: loginSetupError(error) };
  }

  let valid = false;
  if (row) {
    if (!isPasswordHash(row.password_hash)) {
      return { ok: false, error: 'The stored password hash for this admin is incomplete or malformed. Re-run the admin INSERT with the full hash.' };
    }
    try {
      valid = await verifyPassword(parsed.data.password, row.password_hash);
    } catch (error) {
      console.error('[admin] stored password hash is malformed', error);
      return { ok: false, error: 'The stored password hash for this admin is malformed. Re-run the admin INSERT with the full hash.' };
    }
  }
  // Same generic message for unknown email and wrong password.
  if (!row || !valid) return { ok: false, error: 'Invalid email or password' };

  await startSession(row);
  const next = str(fd, 'next');
  redirect(next && /^\/admin(\/|$)/.test(next) && !next.startsWith('//') ? next : '/admin'); // no open redirects
}

export async function logout(): Promise<void> {
  await endSession();
  redirect('/admin/login');
}

// ---------------------------------------------------------------- products
const openingSchema = z.object({ qty: z.coerce.number().int().min(0).max(1_000_000).default(0), cost: zMoney.default(0) });

export async function createProductAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let id = 0;
  const state = await adminAction(async () => {
    const opening = openingSchema.parse({ qty: str(fd, 'openingQty'), cost: str(fd, 'openingCost') });
    id = await products.createProduct(products.parseProductForm(fd), products.imageFiles(fd), opening);
    await catalogChanged();
  });
  if (state?.ok) redirect(`/admin/products/${id}?created=1`);
  return state;
}

export async function updateProductAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await products.updateProduct(idFrom(fd), products.parseProductForm(fd), products.imageFiles(fd));
    await catalogChanged();
    revalidatePath('/admin/products');
    return 'Product saved';
  });
}

export async function setProductActiveAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const active = bool(fd, 'active');
    await products.setProductActive(idFrom(fd), active);
    await catalogChanged();
    revalidatePath('/admin/products');
    return active ? 'Product activated' : 'Product deactivated (hidden from the shop)';
  });
}

export async function imageAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const productId = idFrom(fd, 'productId');
    const imageId = idFrom(fd, 'imageId');
    if (fd.get('op') === 'delete') await products.deleteImage(productId, imageId);
    else await products.setPrimaryImage(productId, imageId);
    await catalogChanged();
    revalidatePath(`/admin/products/${productId}`);
    return fd.get('op') === 'delete' ? 'Image removed' : 'Main image updated';
  });
}

// ---------------------------------------------------------------- orders
export async function changeOrderStatusAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const id = idFrom(fd);
    const next = z.enum(ORDER_STATUSES).parse(fd.get('status'));
    await changeOrderStatus(id, next);
    revalidatePath('/admin', 'layout');
    return `Order #${id} → ${next}`;
  });
}

// ---------------------------------------------------------------- categories & zones
const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lower-case letters, digits and hyphens only');

export async function saveCategoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({ name: z.string().min(1).max(100), slug: slugSchema, sortOrder: z.coerce.number().int().default(0) })
      .parse({ name: str(fd, 'name'), slug: str(fd, 'slug')?.toLowerCase(), sortOrder: str(fd, 'sortOrder') });
    await catalog.saveCategory(optionalId(fd), { ...d, active: bool(fd, 'active') });
    await catalogChanged();
    revalidatePath('/admin/categories');
    return 'Category saved';
  });
}

export async function saveZoneAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({ name: z.string().min(1).max(100), charge: zMoney, freeDeliveryAbove: zMoney.nullable(), sortOrder: z.coerce.number().int().default(0) })
      .parse({ name: str(fd, 'name'), charge: str(fd, 'charge'), freeDeliveryAbove: str(fd, 'freeDeliveryAbove') ?? null, sortOrder: str(fd, 'sortOrder') });
    await catalog.saveZone(optionalId(fd), { ...d, active: bool(fd, 'active') });
    await catalogChanged();
    revalidatePath('/admin/delivery-zones');
    return 'Delivery zone saved';
  });
}

// ---------------------------------------------------------------- vendors, purchases, stock
export async function saveVendorAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({
      name: z.string().min(1).max(200), phone: z.string().max(30).nullable(), address: z.string().max(500).nullable(), note: z.string().max(1000).nullable(),
    }).parse({ name: str(fd, 'name'), phone: str(fd, 'phone') ?? null, address: str(fd, 'address') ?? null, note: str(fd, 'note') ?? null });
    await catalog.saveVendor(optionalId(fd), d);
    revalidatePath('/admin/vendors');
    return 'Vendor saved';
  });
}

export async function deleteVendorAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await catalog.deleteVendor(idFrom(fd));
    revalidatePath('/admin/vendors');
    return 'Vendor deleted';
  });
}

export async function recordPurchaseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const productIds = fd.getAll('productId').map(String);
    const qtys = fd.getAll('qty').map(String);
    const prices = fd.getAll('buyingPrice').map(String);
    const lines = z.array(z.object({ productId: zId, qty: z.coerce.number().int().min(1).max(1_000_000), buyingPrice: zMoney }))
      .min(1, 'Add at least one item')
      .parse(productIds.map((productId, i) => ({ productId, qty: qtys[i], buyingPrice: prices[i] })).filter((l) => l.productId !== ''));
    const id = await recordPurchase({
      vendorId: idFrom(fd, 'vendorId'),
      purchaseDate: zDate.parse(str(fd, 'purchaseDate')),
      note: str(fd, 'note') ?? null,
      lines,
    });
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return `Purchase #${id} recorded; stock and average cost updated`;
  });
}

export async function adjustStockAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const delta = z.coerce.number().int().parse(str(fd, 'delta'));
    await adjustStock(idFrom(fd), delta, str(fd, 'note') ?? null);
    revalidatePath('/admin', 'layout');
    return 'Stock adjusted';
  });
}

// ---------------------------------------------------------------- expenses
export async function saveExpenseCategoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await catalog.saveExpenseCategory(optionalId(fd), z.string().min(1).max(100).parse(str(fd, 'name')));
    revalidatePath('/admin/expenses');
    return 'Expense category saved';
  });
}

export async function deleteExpenseCategoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await catalog.deleteExpenseCategory(idFrom(fd));
    revalidatePath('/admin/expenses');
    return 'Expense category deleted';
  });
}

export async function addExpenseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({ categoryId: zId, amount: zMoney.refine((n) => n > 0, 'must be more than 0'), note: z.string().max(500).nullable(), date: zDate })
      .parse({ categoryId: str(fd, 'categoryId'), amount: str(fd, 'amount'), note: str(fd, 'note') ?? null, date: str(fd, 'date') });
    await catalog.addExpense(d);
    revalidatePath('/admin', 'layout');
    return 'Expense added';
  });
}

export async function deleteExpenseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await catalog.deleteExpense(idFrom(fd));
    revalidatePath('/admin', 'layout');
    return 'Expense deleted';
  });
}
