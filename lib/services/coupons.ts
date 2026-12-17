import 'server-only';
import { db, num, UserFacingError, type Queryable } from '@/lib/db';
import { dhakaToday } from './reports';

export type CouponKind = 'PERCENT' | 'FIXED';
export interface CouponForm {
  code: string; kind: CouponKind; value: number; minOrder: number; maxDiscount: number | null;
  startsOn: string | null; endsOn: string | null; usageLimit: number | null; active: boolean;
}

export const normalizeCode = (code: string) => code.trim().toUpperCase();
const round2 = (n: number) => Math.round(n * 100) / 100;

interface CouponRow { id: number; code: string; kind: CouponKind; value: string; min_order: string; max_discount: string | null; starts_on: string | null; ends_on: string | null; usage_limit: number | null; active: boolean; used: number }

/** Discount for an items subtotal. Never more than the subtotal. */
export function discountFor(c: { kind: CouponKind; value: number; maxDiscount: number | null }, subtotal: number): number {
  let d = c.kind === 'PERCENT' ? (subtotal * c.value) / 100 : c.value;
  if (c.maxDiscount !== null) d = Math.min(d, c.maxDiscount);
  return round2(Math.max(0, Math.min(d, subtotal)));
}

/**
 * Checks a code for an items subtotal and returns the discount. With lock=true (inside the
 * order transaction) the coupon row is locked, so a usage limit cannot be overrun by two
 * orders at the same moment.
 */
export async function applyCoupon(q: Queryable, rawCode: string, subtotal: number, lock = false): Promise<{ code: string; discount: number }> {
  const code = normalizeCode(rawCode);
  const [c] = await q.query<CouponRow>(
    `SELECT id, code, kind, value, min_order, max_discount, starts_on::text, ends_on::text, usage_limit, active,
            (SELECT count(*) FROM orders o WHERE o.coupon_code = c.code AND o.status <> 'CANCELLED')::int AS used
       FROM coupons c WHERE code = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [code],
  );
  const today = dhakaToday();
  if (!c || !c.active || (c.starts_on && today < c.starts_on) || (c.ends_on && today > c.ends_on)) {
    throw new UserFacingError('এই কুপন কোডটি সঠিক নয় বা মেয়াদ শেষ।');
  }
  if (c.usage_limit !== null && c.used >= c.usage_limit) throw new UserFacingError('এই কুপনের ব্যবহার সীমা শেষ হয়ে গেছে।');
  if (subtotal < num(c.min_order)) throw new UserFacingError(`এই কুপন পেতে অন্তত ৳${num(c.min_order)}-এর পণ্য কিনতে হবে।`);
  return { code: c.code, discount: discountFor({ kind: c.kind, value: num(c.value), maxDiscount: c.max_discount === null ? null : num(c.max_discount) }, subtotal) };
}

export async function listCoupons() {
  const rows = await db.query<CouponRow & { revenue_discount: string }>(
    `SELECT c.id, c.code, c.kind, c.value, c.min_order, c.max_discount, c.starts_on::text, c.ends_on::text, c.usage_limit, c.active,
            (SELECT count(*) FROM orders o WHERE o.coupon_code = c.code AND o.status <> 'CANCELLED')::int AS used,
            (SELECT COALESCE(SUM(o.discount), 0) FROM orders o WHERE o.coupon_code = c.code AND o.status = 'DELIVERED') AS revenue_discount
       FROM coupons c ORDER BY c.active DESC, c.id DESC`,
  );
  return rows.map((r) => ({
    id: r.id, code: r.code, kind: r.kind, value: num(r.value), minOrder: num(r.min_order), maxDiscount: r.max_discount === null ? null : num(r.max_discount),
    startsOn: r.starts_on, endsOn: r.ends_on, usageLimit: r.usage_limit, active: r.active, used: r.used, discountGiven: num(r.revenue_discount),
  }));
}

export async function saveCoupon(id: number | null, d: CouponForm): Promise<void> {
  if (d.kind === 'PERCENT' && d.value > 100) throw new UserFacingError('শতাংশ ১০০-র বেশি হতে পারে না');
  if (d.startsOn && d.endsOn && d.endsOn < d.startsOn) throw new UserFacingError('শেষের তারিখ শুরুর আগে হতে পারে না');
  const values = [normalizeCode(d.code), d.kind, d.value, d.minOrder, d.maxDiscount, d.startsOn, d.endsOn, d.usageLimit, d.active];
  try {
    if (id === null) {
      await db.query(
        `INSERT INTO coupons (code, kind, value, min_order, max_discount, starts_on, ends_on, usage_limit, active) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        values,
      );
    } else {
      // The code is the link to past orders, so it is not renamed.
      const rows = await db.query(
        `UPDATE coupons SET kind = $2, value = $3, min_order = $4, max_discount = $5, starts_on = $6, ends_on = $7, usage_limit = $8, active = $9
          WHERE id = $1 RETURNING id`,
        [id, ...values.slice(1)],
      );
      if (!rows.length) throw new UserFacingError('কুপন পাওয়া যায়নি');
    }
  } catch (e) {
    if ((e as { code?: string })?.code === '23505') throw new UserFacingError('এই কোডের কুপন আগে থেকেই আছে');
    throw e;
  }
}

export async function listCouponOptions() {
  return db.query<{ id: number; code: string }>('SELECT id, code FROM coupons WHERE active ORDER BY code');
}
