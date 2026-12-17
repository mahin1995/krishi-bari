import type { z } from 'zod';

/**
 * Plain-Bangla zod messages. zod's own Bangla locale mixes in English type
 * names ("প্রত্যাশিত number, প্রাপ্ত NaN"); this map covers the common cases and
 * returns undefined for the rest, so the locale is still the fallback.
 * Messages written on a schema itself always win over this map.
 */
export const bnErrorMap = (iss: z.core.$ZodRawIssue): string | undefined => {
  switch (iss.code) {
    case 'invalid_type': {
      const input = iss.input;
      if (input === undefined || input === null || input === '') return 'এই ঘরটি পূরণ করুন';
      if (iss.expected === 'number') return 'সঠিক সংখ্যা লিখুন';
      if (iss.expected === 'int') return 'পূর্ণ সংখ্যা লিখুন (দশমিক নয়)';
      if (iss.expected === 'boolean') return 'হ্যাঁ বা না বেছে নিন';
      return 'সঠিক মান দিন';
    }
    case 'too_small': {
      const min = Number(iss.minimum);
      if (iss.origin === 'string') return min <= 1 ? 'এই ঘরটি পূরণ করুন' : `অন্তত ${min} অক্ষর লিখুন`;
      if (iss.origin === 'array' || iss.origin === 'set') return `অন্তত ${min}টি যোগ করুন`;
      if (iss.origin === 'number' || iss.origin === 'bigint') return iss.inclusive ? `${min} বা তার বেশি দিন` : `${min}-এর বেশি দিন`;
      return undefined;
    }
    case 'too_big': {
      const max = Number(iss.maximum);
      if (iss.origin === 'string') return `সর্বোচ্চ ${max} অক্ষর লেখা যাবে`;
      if (iss.origin === 'array' || iss.origin === 'set') return `সর্বোচ্চ ${max}টি দেওয়া যাবে`;
      if (iss.origin === 'number' || iss.origin === 'bigint') return iss.inclusive ? `${max} বা তার কম দিন` : `${max}-এর কম দিন`;
      return undefined;
    }
    case 'invalid_format':
      if (iss.format === 'email') return 'সঠিক ইমেইল ঠিকানা দিন';
      if (iss.format === 'url') return 'সঠিক লিংক দিন';
      return 'সঠিক ফরম্যাটে লিখুন';
    case 'invalid_value':
      return 'তালিকা থেকে একটি বেছে নিন';
    case 'not_multiple_of':
      return 'সর্বোচ্চ দুই দশমিক ঘর পর্যন্ত দিন';
    default:
      return undefined;
  }
};
