import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { z, ZodError } from 'zod';
import { MANAGEMENT, type Role } from '@/lib/auth/roles';
import { requireAdmin, type AdminUser } from '@/lib/auth/session';
import { UserFacingError } from '@/lib/db';

z.config(z.locales.bn()); // zod validation messages in Bangla

export type ActionState = { ok: true; message: string } | { ok: false; error: string } | null;

const PG_MESSAGES: Record<string, string> = {
  '23505': 'এই নাম/মান আগেই ব্যবহার হয়েছে (একই হতে পারবে না)।',
  '23503': 'এটি অন্য তথ্যের সাথে যুক্ত, তাই মোছা যাবে না। বরং নিষ্ক্রিয় করুন।',
  '23514': 'একটি মান অনুমোদিত সীমার বাইরে।',
};

/** Form field names shown in validation errors. */
const FIELD_LABELS: Record<string, string> = {
  name: 'নাম', email: 'ইমেইল', username: 'ইউজারনেম', password: 'পাসওয়ার্ড', amount: 'টাকার পরিমাণ', date: 'তারিখ', qty: 'পরিমাণ',
  unitCost: 'প্রতি ইউনিট খরচ', buyingPrice: 'কেনা দাম', categoryId: 'খাত', productId: 'পণ্য', reason: 'কারণ',
  slug: 'স্লাগ', charge: 'চার্জ', delta: 'পরিমাণ', month: 'মাস', role: 'ভূমিকা', vendorId: 'সরবরাহকারী',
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
      const field = issue.path.map(String).map((p) => FIELD_LABELS[p] ?? p).join(' › ');
      return { ok: false, error: field ? `${field}: ${issue.message}` : issue.message };
    }
    if (error instanceof UserFacingError) return { ok: false, error: error.message };
    const code = (error as { code?: string }).code;
    if (code && PG_MESSAGES[code]) return { ok: false, error: PG_MESSAGES[code] };
    console.error('[admin] action failed', error);
    return { ok: false, error: 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।' };
  }
}
