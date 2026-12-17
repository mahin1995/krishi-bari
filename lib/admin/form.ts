import { z } from 'zod';

/** FormData helpers: empty strings become undefined/null so zod defaults apply. */
export const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
};
export const bool = (fd: FormData, key: string) => fd.get(key) === 'on' || fd.get(key) === 'true';

export const zMoney = z.coerce.number({ error: 'টাকার পরিমাণ দিন' }).min(0).max(9_999_999_999.99).transform((n) => Math.round(n * 100) / 100);
export const zId = z.coerce.number({ error: 'তালিকা থেকে একটি বেছে নিন' }).int().positive('তালিকা থেকে একটি বেছে নিন');
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'তারিখ দিন (YYYY-MM-DD)');
export const zMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'মাস দিন (YYYY-MM)');
export const zReason = z.string({ error: 'কারণ লিখুন' }).trim().min(3, 'কারণ লিখুন (অন্তত ৩ অক্ষর)').max(300);

/** Login name: lower-case letters, digits and . _ - @ (old accounts use their email). */
export const zUsername = z.string().trim().toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._@-]{2,63}$/, 'ইউজারনেম ৩–৬৪ অক্ষরের হবে: ইংরেজি ছোট হাতের অক্ষর, সংখ্যা আর . _ - চলবে, ফাঁকা জায়গা নয়');
