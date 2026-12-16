/**
 * Storefront data access. Reads from Neon first; if the database is
 * unreachable, not migrated or empty, falls back to the JSON backup in /data
 * so the website keeps working.
 */
import 'server-only';
import { cache } from 'react';
import { db } from './db';
import { readCategoriesFromJson, readDeliveryZonesFromJson, readProductsFromJson } from './product-json';
import { fetchCategoryRecords, fetchDeliveryZoneRecords, fetchProductRecords } from './product-repo';
import type { CategoryRecord, ProductRecord, StoreCategory, StoreDeliveryZone, StoreProduct } from './schemas';

async function withFallback<T>(label: string, fromDb: () => Promise<T[]>, fromJson: () => Promise<T[]>): Promise<T[]> {
  try {
    const rows = await fromDb();
    if (rows.length > 0) return rows;
    console.warn(`[catalog] ${label}: database returned no rows, using JSON backup`);
  } catch (error) {
    console.warn(`[catalog] ${label}: database unavailable, using JSON backup —`, error instanceof Error ? error.message : error);
  }
  return fromJson();
}

const loadCatalog = cache(async () => {
  const [records, categories] = await Promise.all([
    withFallback('products', () => fetchProductRecords(db), async () => (await readProductsFromJson()).filter((p) => p.active)),
    withFallback('categories', () => fetchCategoryRecords(db), async () => (await readCategoriesFromJson()).filter((c) => c.active)),
  ]);
  return { products: records.map((r) => toStoreProduct(r, categories)), categories };
});

function toStoreProduct(record: ProductRecord, categories: CategoryRecord[]): StoreProduct {
  return {
    slug: record.slug,
    name: record.name,
    description: record.description,
    category: record.category,
    categoryName: categories.find((c) => c.slug === record.category)?.name ?? '',
    price: record.sellingPrice,
    compareAtPrice: record.compareAtPrice !== null && record.compareAtPrice > record.sellingPrice ? record.compareAtPrice : null,
    pack: record.packSize,
    badge: record.badge,
    keywords: record.keywords,
    images: record.images.length ? record.images.map((i) => i.url) : ['/assets/krishi-bari-mark.webp'],
  };
}

export async function getProducts(): Promise<StoreProduct[]> {
  return (await loadCatalog()).products;
}

export async function getProductBySlug(slug: string): Promise<StoreProduct | null> {
  return (await loadCatalog()).products.find((p) => p.slug === slug) ?? null;
}

export async function getCategories(): Promise<StoreCategory[]> {
  return (await loadCatalog()).categories.map(({ slug, name }) => ({ slug, name }));
}

export const getDeliveryZones = cache(async (): Promise<StoreDeliveryZone[]> => {
  const zones = await withFallback(
    'delivery zones',
    () => fetchDeliveryZoneRecords(db),
    async () => (await readDeliveryZonesFromJson()).filter((z) => z.active),
  );
  return zones.map(({ id, name, charge, freeDeliveryAbove }) => ({ id, name, charge, freeDeliveryAbove }));
});
