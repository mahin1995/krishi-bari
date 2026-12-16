export type CategoryId = 'mushroom' | 'oil' | 'spices' | 'honey' | 'pantry';
export type IconName =
  | 'leaf' | 'bag' | 'search' | 'left' | 'grid' | 'mushroom' | 'drop'
  | 'grain' | 'jar' | 'box' | 'truck' | 'plus' | 'close';

export interface Category {
  id: CategoryId | 'all';
  label: string;
  icon: IconName;
  color: string;
}

export interface Product {
  id: string;
  category: CategoryId;
  name: string;
  pack: string;
  price: number;
  badge?: string;
  keywords: string;
  description: string;
}

export const categories: readonly Category[] = [
  { id: 'all', label: 'সব পণ্য', icon: 'grid', color: '#F0DFD2' },
  { id: 'mushroom', label: 'মাশরুম', icon: 'mushroom', color: '#f1e8d9' },
  { id: 'oil', label: 'তেল', icon: 'drop', color: '#f5edce' },
  { id: 'spices', label: 'মসলা', icon: 'leaf', color: '#f5e4d7' },
  { id: 'honey', label: 'মধু', icon: 'jar', color: '#f4ebd4' },
  { id: 'pantry', label: 'চাল ও ডাল', icon: 'grain', color: '#EEE1CE' },
];

export const products: readonly Product[] = [
  { id: 'mushroom', category: 'mushroom', name: 'অয়েস্টার মাশরুম', pack: '২৫০ গ্রাম', price: 120, badge: 'মাশরুম', keywords: 'মাসরুম মাশরুম oyster mushroom', description: 'ভাজি, স্যুপ বা সবজির সঙ্গে রান্না করার জন্য কোমল অয়েস্টার মাশরুম। ফ্রিজে রাখুন এবং রান্নার আগে পরিষ্কার করে নিন।' },
  { id: 'oil', category: 'oil', name: 'ঘানির সরিষার তেল', pack: '১ লিটার', price: 390, badge: 'সরিষার তেল', keywords: 'সর্ষের তেল সর্সার তেল mustard oil', description: 'ভর্তা, ভাজি ও মাছের ঝোলে সরিষার পরিচিত ঘ্রাণ। বোতল বন্ধ করে শীতল ও শুকনো জায়গায় রাখুন।' },
  { id: 'turmeric', category: 'spices', name: 'হলুদ গুঁড়া', pack: '২০০ গ্রাম', price: 145, keywords: 'turmeric spice', description: 'ডাল, মাছ বা তরকারিতে রং ও স্বাদের জন্য গুঁড়া হলুদ। শুকনো চামচ ব্যবহার করুন।' },
  { id: 'honey', category: 'honey', name: 'সরিষা ফুলের মধু', pack: '৫০০ গ্রাম', price: 420, keywords: 'honey', description: 'চা, রুটি বা দইয়ের সঙ্গে পরিবেশনের জন্য সরিষা ফুলের মধু। স্বাভাবিকভাবে দানা বাঁধতে পারে।' },
  { id: 'dal', category: 'pantry', name: 'সোনা মুগ ডাল', pack: '৫০০ গ্রাম', price: 140, keywords: 'dal lentil mung', description: 'ভুনা ডাল ও খিচুড়ির জন্য ছোট দানার মুগ ডাল। রান্নার আগে ধুয়ে নিন।' },
  { id: 'rice', category: 'pantry', name: 'সুগন্ধি চিনিগুঁড়া চাল', pack: '১ কেজি', price: 185, keywords: 'rice চাল চিনিগুড়া', description: 'পোলাও, পায়েস ও উৎসবের রান্নার জন্য ছোট দানার সুগন্ধি চাল।' },
];

const productMap = new Map(products.map((product) => [product.id, product]));

export const getProduct = (id: string): Product | undefined => productMap.get(id);

export const categoryLabel = (id: CategoryId): string =>
  categories.find((category) => category.id === id)?.label ?? '';

export const shippingFees = { dhaka: 70, outside: 130 } as const;
export type DeliveryZone = keyof typeof shippingFees;

export const MAX_QUANTITY = 99;
