'use server';

import { UserFacingError } from '@/lib/db';
import { createOrder, type CheckoutInput } from '@/lib/services/orders';
import { ZodError } from 'zod';

export type CheckoutResult = { ok: true; orderId: number; total: number } | { ok: false; error: string };

export async function placeOrder(input: CheckoutInput): Promise<CheckoutResult> {
  try {
    const { orderId, total } = await createOrder(input);
    return { ok: true, orderId, total };
  } catch (error) {
    if (error instanceof ZodError) return { ok: false, error: error.issues[0]?.message ?? 'তথ্য ঠিকমতো দিন।' };
    if (error instanceof UserFacingError) return { ok: false, error: error.message };
    console.error('placeOrder failed', error);
    return { ok: false, error: 'এই মুহূর্তে অর্ডার নেওয়া যাচ্ছে না। কিছুক্ষণ পরে আবার চেষ্টা করুন।' };
  }
}
