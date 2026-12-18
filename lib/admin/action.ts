import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { z, ZodError } from 'zod';
import { MANAGEMENT, type Role } from '@/lib/auth/roles';
import { requireAdmin, type AdminUser } from '@/lib/auth/session';
import { UserFacingError } from '@/lib/db';
import { bnErrorMap } from './bn-errors';

z.config(z.locales.bn()); // zod validation messages in Bangla…
z.config({ customError: bnErrorMap }); // …in plain words for the common cases

/** `field` names the form input the error is about, so the form can highlight it. */
export type ActionState = { ok: true; message: string } | { ok: false; error: string; field?: string } | null;

const PG_MESSAGES: Record<string, string> = {
  '23505': 'এই নাম/মান আগেই ব্যবহার হয়েছে (একই হতে পারবে না)।',
  '23503': 'এটি অন্য তথ্যের সাথে যুক্ত, তাই মোছা যাবে না। বরং নিষ্ক্রিয় করুন।',
  '23514': 'একটি মান অনুমোদিত সীমার বাইরে।',
};

/** Form field names shown in validation errors. */
const FIELD_LABELS: Record<string, string> = {
  name: 'নাম', email: 'ইমেইল', username: 'ইউজারনেম', password: 'পাসওয়ার্ড', current: 'বর্তমান পাসওয়ার্ড', confirm: 'পাসওয়ার্ড আবার',
  amount: 'টাকার পরিমাণ', date: 'তারিখ', purchaseDate: 'তারিখ', startsOn: 'শুরুর তারিখ', endsOn: 'শেষের তারিখ', month: 'মাস',
  qty: 'পরিমাণ', delta: 'পরিমাণ', openingQty: 'শুরুর স্টক', openingCost: 'শুরুর ক্রয়মূল্য',
  unitCost: 'প্রতি ইউনিট খরচ', buyingPrice: 'কেনা দাম', price: 'বিক্রয় দাম', unitPrice: 'বিক্রয় দাম', sellingPrice: 'বিক্রয়মূল্য', compareAtPrice: 'আগের দাম',
  categoryId: 'ক্যাটাগরি/খাত', productId: 'পণ্য', vendorId: 'সরবরাহকারী/ক্রেতা', orderId: 'অর্ডার', couponId: 'কুপন',
  reason: 'কারণ', note: 'নোট', description: 'বিবরণ', title: 'শিরোনাম', body: 'বিবরণ', slug: 'স্লাগ', badge: 'ব্যাজ', keywords: 'খোঁজার শব্দ',
  packSize: 'প্যাকের মাপ', lowStockThreshold: 'স্টক কমের সতর্কসীমা', sortOrder: 'ক্রম', charge: 'চার্জ', freeDeliveryAbove: 'ফ্রি ডেলিভারির সীমা',
  role: 'ভূমিকা', phone: 'ফোন', address: 'ঠিকানা', code: 'কুপন কোড', kind: 'ধরন', value: 'ছাড়ের মান', minOrder: 'সর্বনিম্ন অর্ডার',
  maxDiscount: 'সর্বোচ্চ ছাড়', usageLimit: 'ব্যবহারের সীমা', buttonText: 'বাটনের লেখা', buttonLink: 'বাটনের লিংক', direction: 'ধরন', status: 'অবস্থা',
  openingDue: 'আগের বাকি', paidAmount: 'এখন দেওয়া টাকা', paidMode: 'টাকা দেওয়া', method: 'কীভাবে দিলেন', purchaseId: 'কোন ক্রয়ের জন্য',
};

/**
 * Wraps every admin Server Action: sign-in + role check, validation and DB
 * errors -> a Bangla message. Default: OWNER and MANAGER only.
 */
export async function adminAction(run: (user: AdminUser) => Promise<string | void>, roles: readonly Role[] = MANAGEMENT): Promise<ActionState> {
  const user = await requireAdmin();
  if (!roles.includes(user.role)) return { ok: false, error: 'এই কাজের অনুমতি আপনার নেই।' };
  try {
    const message = await run(user);
    return { ok: true, message: message ?? 'সংরক্ষণ হয়েছে' };
  } catch (error) {
    unstable_rethrow(error); // let redirect()/notFound() through
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      const names = issue.path.filter((p): p is string => typeof p === 'string');
      const label = names.map((p) => FIELD_LABELS[p]).filter(Boolean).join(' › ');
      const row = issue.path.find((p) => typeof p === 'number');
      const where = [typeof row === 'number' ? `${row + 1} নম্বর সারি` : '', label].filter(Boolean).join(' › ');
      return { ok: false, error: where ? `${where}: ${issue.message}` : issue.message, field: names.at(-1) };
    }
    if (error instanceof UserFacingError) return { ok: false, error: error.message };
    const code = (error as { code?: string }).code;
    if (code && PG_MESSAGES[code]) return { ok: false, error: PG_MESSAGES[code] };
    console.error('[admin] action failed', error);
    return { ok: false, error: 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।' };
  }
}
