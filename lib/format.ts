const numberFormat = new Intl.NumberFormat('bn-BD');

export const bnNumber = (n: number): string => numberFormat.format(n);
export const money = (n: number): string => '৳' + bnNumber(n);

export const imagePath = (name: string): string => `/assets/${name}.webp`;
export const productPath = (id: string): string => `/products/${encodeURIComponent(id)}`;
