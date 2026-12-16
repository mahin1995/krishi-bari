const numberFormat = new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 });

export const bnNumber = (n: number): string => numberFormat.format(n);
export const money = (n: number): string => '৳' + bnNumber(n);

export const productPath = (slug: string): string => `/products/${encodeURIComponent(slug)}`;
