'use server';

import { UserFacingError } from '@/lib/db';
import { db } from '@/lib/db';
import { applyCoupon } from '@/lib/services/coupons';
import { createOrder, type CheckoutInput } from '@/lib/services/orders';
import { ZodError } from 'zod';

export type CheckoutResult = { ok: true; orderId: number; total: number; discount: number } | { ok: false; error: string };
export type CouponResult = { ok: true; code: string; discount: number } | { ok: false; error: string };

export async function placeOrder(input: CheckoutInput): Promise<CheckoutResult> {
  try {
    const { orderId, total, discount } = await createOrder(input);
    return { ok: true, orderId, total, discount };
  } catch (error) {
    if (error instanceof ZodError) return { ok: false, error: error.issues[0]?.message ?? 'তথ্য ঠিকমতো দিন।' };
    if (error instanceof UserFacingError) return { ok: false, error: error.message };
    console.error('placeOrder failed', error);
    return { ok: false, error: 'এই মুহূর্তে অর্ডার নেওয়া যাচ্ছে না। কিছুক্ষণ পরে আবার চেষ্টা করুন।' };
  }
}

/** Preview only: the order recomputes the discount from database prices. */
export async function checkCoupon(code: string, subtotal: number): Promise<CouponResult> {
  if (typeof code !== 'string' || !code.trim() || code.length > 40 || !Number.isFinite(subtotal) || subtotal < 0) return { ok: false, error: 'কুপন কোড লিখুন' };
  try {
    return { ok: true, ...(await applyCoupon(db, code, subtotal)) };
  } catch (error) {
    if (error instanceof UserFacingError) return { ok: false, error: error.message };
    console.error('checkCoupon failed', error);
    return { ok: false, error: 'এই মুহূর্তে কুপন যাচাই করা যাচ্ছে না।' };
  }
}
