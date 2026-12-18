'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { adminAction, type ActionState } from '@/lib/admin/action';
import { monthLabel } from '@/lib/admin/format';
import { ORDER_STATUS_LABELS } from '@/lib/admin/labels';
import { bool, str, zDate, zId, zMoney, zMonth, zReason, zUsername } from '@/lib/admin/form';
import { isPasswordHash, verifyPassword } from '@/lib/auth/password';
import { EVERYONE, OWNER_ONLY, ROLES } from '@/lib/auth/roles';
import { endSession, startSession } from '@/lib/auth/session';
import { db, UserFacingError } from '@/lib/db';
import { catalogChanged } from '@/lib/revalidate';
import * as catalog from '@/lib/services/catalog-admin';
import { deletePurchase, recordPurchase } from '@/lib/services/inventory';
import * as cash from '@/lib/services/cash';
import * as payables from '@/lib/services/payables';
import * as coupons from '@/lib/services/coupons';
import * as promos from '@/lib/services/promos';
import * as refunds from '@/lib/services/refunds';
import * as stockOut from '@/lib/services/stock-out';
import { closeMonth, reopenMonth } from '@/lib/services/months';
import { changeOrderStatus, ORDER_STATUSES } from '@/lib/services/orders';
import * as production from '@/lib/services/production';
import * as products from '@/lib/services/products-admin';
import * as users from '@/lib/services/users';

const idFrom = (fd: FormData, key = 'id') => z.object({ [key]: zId }).parse({ [key]: fd.get(key) })[key];
const optionalId = (fd: FormData) => (str(fd, 'id') ? idFrom(fd) : null);
const reasonFrom = (fd: FormData) => zReason.parse(fd.get('reason') ?? undefined);
const zPassword = z.string({ error: 'পাসওয়ার্ড দিন' }).min(10, 'পাসওয়ার্ড অন্তত ১০ অক্ষরের হতে হবে').max(200);

// ---------------------------------------------------------------- auth
/** Turns a login-time failure into a message that names the setup problem (never a secret). */
function loginSetupError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string }).code;
  if (message.includes('DATABASE_URL is not set')) {
    return 'সার্ভার সেটআপ: এই deployment-এ database URL পাওয়া যায়নি (DATABASE_URL, *_DATABASE_URL, POSTGRES_URL খোঁজা হয়েছে)। Vercel → Settings → Environment Variables (Production)-এ যোগ করে আবার deploy করুন।';
  }
  if (code === '42P01') return 'সার্ভার সেটআপ: database-এ admin_users টেবিল নেই। db/schema.sql চালিয়ে তারপর admin তৈরি করুন।';
  if (code === '28P01' || code === '28000') return 'সার্ভার সেটআপ: DATABASE_URL-এর user/password database গ্রহণ করেনি।';
  if (code === '3D000') return 'সার্ভার সেটআপ: DATABASE_URL-এ দেওয়া database-টি নেই।';
  return 'সার্ভার সেটআপ: database-এ সংযোগ করা যাচ্ছে না। DATABASE_URL আর Vercel function logs ("[admin] login failed") দেখুন।';
}

export async function login(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(200) })
    .safeParse({ username: str(fd, 'username')?.toLowerCase(), password: fd.get('password') });
  if (!parsed.success) return { ok: false, error: 'ইউজারনেম বা পাসওয়ার্ড সঠিক নয়' };

  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    return { ok: false, error: 'সার্ভার সেটআপ: SESSION_SECRET নেই বা ৩২ অক্ষরের কম। Vercel → Settings → Environment Variables-এ যোগ করে আবার deploy করুন।' };
  }

  let row: { id: number; username: string; password_hash: string; active: boolean } | undefined;
  try {
    [row] = await db.query<{ id: number; username: string; password_hash: string; active: boolean }>(
      'SELECT id, username, password_hash, active FROM admin_users WHERE username = $1', [parsed.data.username],
    );
  } catch (error) {
    console.error('[admin] login failed', error);
    return { ok: false, error: loginSetupError(error) };
  }

  let valid = false;
  if (row) {
    if (!isPasswordHash(row.password_hash)) {
      return { ok: false, error: 'এই ইউজারের সংরক্ষিত পাসওয়ার্ড hash অসম্পূর্ণ বা ভুল। পুরো hash দিয়ে admin INSERT আবার চালান।' };
    }
    try {
      valid = await verifyPassword(parsed.data.password, row.password_hash);
    } catch (error) {
      console.error('[admin] stored password hash is malformed', error);
      return { ok: false, error: 'এই ইউজারের সংরক্ষিত পাসওয়ার্ড hash ভুল। পুরো hash দিয়ে admin INSERT আবার চালান।' };
    }
  }
  // Same generic message for unknown username and wrong password.
  if (!row || !valid) return { ok: false, error: 'ইউজারনেম বা পাসওয়ার্ড সঠিক নয়' };
  if (!row.active) return { ok: false, error: 'এই অ্যাকাউন্টটি বন্ধ করা আছে। মালিকের সাথে যোগাযোগ করুন।' };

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
    return 'পণ্য সংরক্ষণ হয়েছে';
  });
}

export async function setProductActiveAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const active = bool(fd, 'active');
    await products.setProductActive(idFrom(fd), active);
    await catalogChanged();
    revalidatePath('/admin/products');
    return active ? 'পণ্য চালু হয়েছে' : 'পণ্য বন্ধ হয়েছে (দোকানে দেখা যাবে না)';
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
    return fd.get('op') === 'delete' ? 'ছবি সরানো হয়েছে' : 'প্রধান ছবি বদলানো হয়েছে';
  });
}

// ---------------------------------------------------------------- orders (all roles)
export async function changeOrderStatusAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const id = idFrom(fd);
    const next = z.enum(ORDER_STATUSES).parse(fd.get('status'));
    await changeOrderStatus(id, next);
    revalidatePath('/admin', 'layout');
    return `অর্ডার #${id} → ${ORDER_STATUS_LABELS[next]}`;
  }, EVERYONE);
}

// ---------------------------------------------------------------- categories & zones
const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা ও হাইফেন');

export async function saveCategoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({ name: z.string().min(1).max(100), slug: slugSchema, sortOrder: z.coerce.number().int().default(0) })
      .parse({ name: str(fd, 'name'), slug: str(fd, 'slug')?.toLowerCase(), sortOrder: str(fd, 'sortOrder') });
    await catalog.saveCategory(optionalId(fd), { ...d, active: bool(fd, 'active') });
    await catalogChanged();
    revalidatePath('/admin/categories');
    return 'ক্যাটাগরি সংরক্ষণ হয়েছে';
  });
}

export async function saveZoneAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({ name: z.string().min(1).max(100), charge: zMoney, freeDeliveryAbove: zMoney.nullable(), sortOrder: z.coerce.number().int().default(0) })
      .parse({ name: str(fd, 'name'), charge: str(fd, 'charge'), freeDeliveryAbove: str(fd, 'freeDeliveryAbove') ?? null, sortOrder: str(fd, 'sortOrder') });
    await catalog.saveZone(optionalId(fd), { ...d, active: bool(fd, 'active') });
    await catalogChanged();
    revalidatePath('/admin/delivery-zones');
    return 'ডেলিভারি এলাকা সংরক্ষণ হয়েছে';
  });
}

// ---------------------------------------------------------------- vendors, purchases, stock
export async function saveVendorAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({
      name: z.string().min(1).max(200), phone: z.string().max(30).nullable(), address: z.string().max(500).nullable(), note: z.string().max(1000).nullable(),
      openingDue: zMoney,
    }).parse({ name: str(fd, 'name'), phone: str(fd, 'phone') ?? null, address: str(fd, 'address') ?? null, note: str(fd, 'note') ?? null, openingDue: str(fd, 'openingDue') ?? 0 });
    await catalog.saveVendor(optionalId(fd), d);
    revalidatePath('/admin', 'layout');
    return 'সরবরাহকারী সংরক্ষণ হয়েছে';
  });
}

export async function deleteVendorAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await catalog.deleteVendor(idFrom(fd));
    revalidatePath('/admin/vendors');
    return 'সরবরাহকারী মুছে ফেলা হয়েছে';
  });
}

export async function recordPurchaseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const productIds = fd.getAll('productId').map(String);
    const qtys = fd.getAll('qty').map(String);
    const prices = fd.getAll('buyingPrice').map(String);
    const lines = z.array(z.object({ productId: zId, qty: z.coerce.number().int().min(1).max(1_000_000), buyingPrice: zMoney }))
      .min(1, 'অন্তত একটি পণ্য যোগ করুন')
      .parse(productIds.map((productId, i) => ({ productId, qty: qtys[i], buyingPrice: prices[i] })).filter((l) => l.productId !== ''));
    // FULL: whole bill paid now (default) · NONE: all on credit · PART: paidAmount now, rest owed.
    const mode = z.enum(['FULL', 'NONE', 'PART']).catch('FULL').parse(fd.get('paidMode'));
    const total = lines.reduce((s, l) => s + Math.round(l.buyingPrice * 100) * l.qty, 0) / 100;
    const paidAmount = mode === 'FULL' ? total : mode === 'NONE' ? 0 : zMoney.parse(str(fd, 'paidAmount'));
    const id = await recordPurchase({
      vendorId: idFrom(fd, 'vendorId'),
      purchaseDate: zDate.parse(str(fd, 'purchaseDate')),
      note: str(fd, 'note') ?? null,
      lines,
      paidAmount,
    }, user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    const due = Math.round((total - paidAmount) * 100) / 100;
    return `ক্রয় #${id} সংরক্ষণ হয়েছে; স্টক ও গড় ক্রয়মূল্য হালনাগাদ হয়েছে${due > 0 ? `। সরবরাহকারীর কাছে বাকি রইল ৳${due}` : ''}`;
  });
}

export async function deletePurchaseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const id = idFrom(fd);
    await deletePurchase(id, reasonFrom(fd), user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return `ক্রয় #${id} মুছে ফেলা হয়েছে; স্টক ও গড় ক্রয়মূল্য আগের অবস্থায় ফেরানো হয়েছে`;
  });
}

// ---------------------------------------------------------------- supplier dues
export async function recordVendorPaymentAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const d = z.object({
      vendorId: zId, date: zDate, amount: zMoney.refine((n) => n > 0, 'শূন্যের বেশি টাকা দিন'),
      method: z.enum(payables.PAYMENT_METHODS), purchaseId: zId.nullable(), note: z.string().max(500).nullable(),
    }).parse({
      vendorId: fd.get('vendorId'), date: str(fd, 'date'), amount: str(fd, 'amount'), method: fd.get('method') ?? 'CASH',
      purchaseId: str(fd, 'purchaseId') ?? null, note: str(fd, 'note') ?? null,
    });
    const { due } = await payables.recordVendorPayment(d, user.id);
    revalidatePath('/admin', 'layout');
    return `৳${d.amount} পরিশোধ লেখা হয়েছে, ক্যাশ বই থেকেও বাদ গেছে। ${due > 0 ? `এখন বাকি ৳${due}` : due < 0 ? `অগ্রিম দেওয়া আছে ৳${-due}` : 'আর কোনো বাকি নেই'}`;
  });
}

export async function deleteVendorPaymentAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    await payables.deleteVendorPayment(idFrom(fd), reasonFrom(fd), user.id);
    revalidatePath('/admin', 'layout');
    return 'পরিশোধ মুছে ফেলা হয়েছে; বাকি আর ক্যাশ আগের অবস্থায় ফিরেছে';
  });
}

// ---------------------------------------------------------------- stock out: damage and wholesale
export async function recordDamageAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const d = z.object({ productId: zId, qty: z.coerce.number().int().min(1, 'পরিমাণ দিন').max(1_000_000), date: zDate, reason: zReason })
      .parse({ productId: fd.get('productId'), qty: str(fd, 'qty'), date: str(fd, 'date'), reason: fd.get('reason') ?? undefined });
    await stockOut.recordDamage(d, user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return 'নষ্ট মাল লেখা হয়েছে; স্টক থেকে বাদ গেছে';
  });
}

export async function deleteDamageAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    await stockOut.deleteDamage(idFrom(fd), reasonFrom(fd), user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return 'এন্ট্রি মুছে ফেলা হয়েছে; মাল স্টকে ফিরেছে';
  });
}

export async function recordWholesaleAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const productIds = fd.getAll('productId').map(String);
    const qtys = fd.getAll('qty').map(String);
    const prices = fd.getAll('price').map(String);
    const lines = z.array(z.object({ productId: zId, qty: z.coerce.number().int().min(1).max(1_000_000), unitPrice: zMoney }))
      .min(1, 'অন্তত একটি পণ্য যোগ করুন')
      .parse(productIds.map((productId, i) => ({ productId, qty: qtys[i], unitPrice: prices[i] })).filter((l) => l.productId !== ''));
    const id = await stockOut.recordWholesale({ vendorId: idFrom(fd, 'vendorId'), date: zDate.parse(str(fd, 'date')), note: str(fd, 'note') ?? null, lines }, user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return `পাইকারি বিক্রি #${id} সংরক্ষণ হয়েছে; স্টক কমেছে, টাকা ক্যাশে ঢুকেছে`;
  });
}

export async function deleteWholesaleAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    await stockOut.deleteWholesale(idFrom(fd), reasonFrom(fd), user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return 'বিক্রি মুছে ফেলা হয়েছে; মাল স্টকে ফিরেছে';
  });
}

// ---------------------------------------------------------------- refunds
export async function createRefundAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const orderId = idFrom(fd, 'orderId');
    const lines: refunds.RefundLine[] = [];
    for (const [key, value] of fd.entries()) {
      const m = /^(good|bad)_(\d+)$/.exec(key);
      if (!m || typeof value !== 'string' || value.trim() === '') continue;
      const qty = z.coerce.number().int('পূর্ণ সংখ্যা দিন').min(0).max(1_000_000).parse(value);
      if (qty > 0) lines.push({ productId: Number(m[2]), qty, restock: m[1] === 'good' });
    }
    const amount = str(fd, 'amount') === undefined ? 0 : zMoney.parse(str(fd, 'amount'));
    await refunds.createRefund({ orderId, date: zDate.parse(str(fd, 'date')), amount, reason: reasonFrom(fd), lines }, user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return `রিফান্ড সংরক্ষণ হয়েছে: ৳${amount} ফেরত${lines.some((l) => l.restock) ? '; ভালো মাল স্টকে ফিরেছে' : ''}`;
  });
}

export async function deleteRefundAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    await refunds.deleteRefund(idFrom(fd), reasonFrom(fd), user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return 'রিফান্ড মুছে ফেলা হয়েছে';
  });
}

// ---------------------------------------------------------------- cash book
export async function addCashEntryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const d = z.object({
      date: zDate, direction: z.enum(['IN', 'OUT']), amount: zMoney.refine((n) => n > 0, 'টাকার পরিমাণ দিন'),
      note: z.string({ error: 'বিবরণ লিখুন' }).trim().min(2, 'বিবরণ লিখুন').max(300),
    }).parse({ date: str(fd, 'date'), direction: fd.get('direction'), amount: str(fd, 'amount'), note: str(fd, 'note') });
    await cash.addCashEntry(d, user.id);
    revalidatePath('/admin', 'layout');
    return d.direction === 'IN' ? 'ক্যাশে জমা লেখা হয়েছে' : 'ক্যাশ থেকে খরচ/উত্তোলন লেখা হয়েছে';
  });
}

export async function deleteCashEntryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    await cash.deleteCashEntry(idFrom(fd), reasonFrom(fd), user.id);
    revalidatePath('/admin', 'layout');
    return 'এন্ট্রি মুছে ফেলা হয়েছে';
  });
}

// ---------------------------------------------------------------- offers: coupons and pop-up
const zOptDate = (fd: FormData, key: string) => (str(fd, key) ? zDate.parse(str(fd, key)) : null);

export async function saveCouponAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({
      code: z.string({ error: 'কোড দিন' }).trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, 'কোড ৩–৩০ অক্ষরের: ইংরেজি অক্ষর, সংখ্যা, - বা _'),
      kind: z.enum(['PERCENT', 'FIXED']),
      value: zMoney.refine((n) => n > 0, 'ছাড়ের পরিমাণ দিন'),
      minOrder: zMoney.default(0),
      maxDiscount: zMoney.nullable(),
      usageLimit: z.coerce.number().int().min(1, 'ব্যবহার সীমা অন্তত ১').nullable(),
    }).parse({
      code: str(fd, 'code') ?? '', kind: fd.get('kind'), value: str(fd, 'value'), minOrder: str(fd, 'minOrder'),
      maxDiscount: str(fd, 'maxDiscount') ?? null, usageLimit: str(fd, 'usageLimit') ?? null,
    });
    await coupons.saveCoupon(optionalId(fd), { ...d, startsOn: zOptDate(fd, 'startsOn'), endsOn: zOptDate(fd, 'endsOn'), active: bool(fd, 'active') });
    revalidatePath('/admin/promos');
    revalidatePath('/', 'layout');
    return `কুপন ${d.code} সংরক্ষণ হয়েছে`;
  });
}

export async function savePromoAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({
      title: z.string({ error: 'শিরোনাম দিন' }).trim().min(2, 'শিরোনাম দিন').max(120),
      body: z.string().max(600).nullable(),
      buttonText: z.string().max(40).nullable(),
      buttonLink: z.string().max(300).refine((v) => /^(\/|https?:\/\/)/.test(v), 'লিংক / বা https:// দিয়ে শুরু হবে').nullable(),
      couponId: zId.nullable(),
    }).parse({
      title: str(fd, 'title'), body: str(fd, 'body') ?? null, buttonText: str(fd, 'buttonText') ?? null,
      buttonLink: str(fd, 'buttonLink') ?? null, couponId: str(fd, 'couponId') ?? null,
    });
    const file = fd.get('image');
    const image = file instanceof File && file.size > 0 ? file : null;
    await promos.savePromo(optionalId(fd), { ...d, startsOn: zOptDate(fd, 'startsOn'), endsOn: zOptDate(fd, 'endsOn'), active: bool(fd, 'active') }, image, bool(fd, 'removeImage'));
    revalidatePath('/admin/promos');
    revalidatePath('/', 'layout');
    return 'অফার সংরক্ষণ হয়েছে; ওয়েবসাইটে কয়েক মিনিটের মধ্যে দেখা যাবে';
  });
}

export async function deletePromoAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await promos.deletePromo(idFrom(fd));
    revalidatePath('/admin/promos');
    revalidatePath('/', 'layout');
    return 'অফার মুছে ফেলা হয়েছে';
  });
}

// ---------------------------------------------------------------- in-house production
export async function addProductionEntryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const d = z.object({
      productId: zId, date: zDate, qty: z.coerce.number().int().min(1).max(1_000_000), unitCost: zMoney, note: z.string().max(500).nullable(),
    }).parse({ productId: str(fd, 'productId'), date: str(fd, 'date'), qty: str(fd, 'qty'), unitCost: str(fd, 'unitCost'), note: str(fd, 'note') ?? null });
    await production.addProductionEntry(d, user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return 'উৎপাদন যোগ হয়েছে; স্টক বেড়েছে';
  });
}

export async function deleteProductionEntryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    await production.deleteProductionEntry(idFrom(fd), reasonFrom(fd), user.id);
    await catalogChanged();
    revalidatePath('/admin', 'layout');
    return 'উৎপাদন এন্ট্রি মুছে ফেলা হয়েছে; স্টক আগের অবস্থায় ফেরানো হয়েছে';
  });
}

export async function addProductionCostAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const d = z.object({
      date: zDate, productId: zId.nullable(), categoryId: zId, amount: zMoney.refine((n) => n > 0, '০-এর বেশি হতে হবে'), note: z.string().max(500).nullable(),
    }).parse({ date: str(fd, 'date'), productId: str(fd, 'productId') ?? null, categoryId: str(fd, 'categoryId'), amount: str(fd, 'amount'), note: str(fd, 'note') ?? null });
    await production.addProductionCost(d, user.id);
    revalidatePath('/admin', 'layout');
    return 'উৎপাদন খরচ যোগ হয়েছে';
  });
}

export async function deleteProductionCostAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    await production.deleteProductionCost(idFrom(fd), reasonFrom(fd), user.id);
    revalidatePath('/admin', 'layout');
    return 'উৎপাদন খরচ মুছে ফেলা হয়েছে';
  });
}

export async function saveProductionCostCategoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await production.saveProductionCostCategory(optionalId(fd), z.string().min(1).max(100).parse(str(fd, 'name')));
    revalidatePath('/admin/production');
    return 'খাত সংরক্ষণ হয়েছে';
  });
}

export async function deleteProductionCostCategoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await production.deleteProductionCostCategory(idFrom(fd));
    revalidatePath('/admin/production');
    return 'খাত মুছে ফেলা হয়েছে';
  });
}

// ---------------------------------------------------------------- other expenses
export async function saveExpenseCategoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await catalog.saveExpenseCategory(optionalId(fd), z.string().min(1).max(100).parse(str(fd, 'name')));
    revalidatePath('/admin/expenses');
    return 'খাত সংরক্ষণ হয়েছে';
  });
}

export async function deleteExpenseCategoryAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await catalog.deleteExpenseCategory(idFrom(fd));
    revalidatePath('/admin/expenses');
    return 'খাত মুছে ফেলা হয়েছে';
  });
}

export async function addExpenseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const d = z.object({ categoryId: zId, amount: zMoney.refine((n) => n > 0, '০-এর বেশি হতে হবে'), note: z.string().max(500).nullable(), date: zDate })
      .parse({ categoryId: str(fd, 'categoryId'), amount: str(fd, 'amount'), note: str(fd, 'note') ?? null, date: str(fd, 'date') });
    await catalog.addExpense(d, user.id);
    revalidatePath('/admin', 'layout');
    return 'খরচ যোগ হয়েছে';
  });
}

export async function deleteExpenseAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    await catalog.deleteExpense(idFrom(fd), reasonFrom(fd), user.id);
    revalidatePath('/admin', 'layout');
    return 'খরচ মুছে ফেলা হয়েছে';
  });
}

// ---------------------------------------------------------------- month close (owner)
export async function closeMonthAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const month = zMonth.parse(str(fd, 'month'));
    await closeMonth(month, user.id);
    revalidatePath('/admin', 'layout');
    return `${monthLabel(month)} বন্ধ করা হয়েছে`;
  }, OWNER_ONLY);
}

export async function reopenMonthAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const month = zMonth.parse(str(fd, 'month'));
    await reopenMonth(month, user.id);
    revalidatePath('/admin', 'layout');
    return `${monthLabel(month)} আবার খোলা হয়েছে`;
  }, OWNER_ONLY);
}

// ---------------------------------------------------------------- users (owner) and own account
export async function createUserAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    const d = z.object({ name: z.string().trim().min(1, 'নাম দিন').max(100), username: zUsername, password: zPassword, role: z.enum(ROLES) })
      .parse({ name: str(fd, 'name'), username: str(fd, 'username') ?? '', password: fd.get('password'), role: fd.get('role') });
    await users.createUser(d);
    revalidatePath('/admin/users');
    return `${d.name}-এর অ্যাকাউন্ট তৈরি হয়েছে`;
  }, OWNER_ONLY);
}

export async function updateUserAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const d = z.object({ name: z.string().trim().min(1, 'নাম দিন').max(100), username: zUsername, role: z.enum(ROLES) })
      .parse({ name: str(fd, 'name'), username: str(fd, 'username') ?? '', role: fd.get('role') });
    await users.updateUser(idFrom(fd), { ...d, active: bool(fd, 'active') }, user.id);
    revalidatePath('/admin/users');
    return 'ইউজার হালনাগাদ হয়েছে';
  }, OWNER_ONLY);
}

export async function resetPasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async () => {
    await users.resetPassword(idFrom(fd), zPassword.parse(fd.get('password')));
    return 'নতুন পাসওয়ার্ড সেট হয়েছে';
  }, OWNER_ONLY);
}

export async function changeOwnPasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return adminAction(async (user) => {
    const current = z.string().min(1, 'বর্তমান পাসওয়ার্ড দিন').parse(fd.get('current') ?? '');
    const next = zPassword.parse(fd.get('password'));
    if (next !== fd.get('confirm')) throw new UserFacingError('নতুন পাসওয়ার্ড দুইবার একই হয়নি');
    await users.changeOwnPassword(user.id, current, next);
    return 'পাসওয়ার্ড বদলানো হয়েছে';
  }, EVERYONE);
}
