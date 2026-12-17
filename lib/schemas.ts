/**
 * Shared validation for product data. The JSON backup files and the database
 * rows are both parsed through these schemas, so they can never drift apart.
 * Safe to import types from Client Components.
 */
import { z } from 'zod';

const money = z.coerce.number().min(0).max(9_999_999_999.99).transform((n) => Math.round(n * 100) / 100);
const slug = z.string().trim().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা ও হাইফেন');

export const ProductImageSchema = z.object({
  url: z.string().trim().min(1).max(1000),
  isPrimary: z.boolean().default(false),
});

/** Shape of data/products/<slug>.json and of a product read from the DB. */
export const ProductRecordSchema = z.object({
  slug,
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).default(''),
  category: slug, // category slug
  sellingPrice: money,
  compareAtPrice: money.nullable().default(null),
  avgCostPrice: money.default(0),
  stockQty: z.coerce.number().int().min(0).default(0),
  lowStockThreshold: z.coerce.number().int().min(0).default(5),
  packSize: z.string().trim().max(100).default(''),
  badge: z.string().trim().max(50).nullable().default(null),
  keywords: z.string().trim().max(500).default(''),
  sortOrder: z.coerce.number().int().default(0),
  active: z.boolean().default(true),
  images: z.array(ProductImageSchema).default([]),
});
export type ProductRecord = z.infer<typeof ProductRecordSchema>;

export const ProductIndexSchema = z.object({ slugs: z.array(slug) });

export const CategoryRecordSchema = z.object({
  slug,
  name: z.string().trim().min(1).max(100),
  active: z.boolean().default(true),
  sortOrder: z.coerce.number().int().default(0),
});
export type CategoryRecord = z.infer<typeof CategoryRecordSchema>;

export const DeliveryZoneRecordSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1).max(100),
  charge: money,
  freeDeliveryAbove: money.nullable().default(null),
  active: z.boolean().default(true),
  sortOrder: z.coerce.number().int().default(0),
});
export type DeliveryZoneRecord = z.infer<typeof DeliveryZoneRecordSchema>;

/** What the storefront (including Client Components) receives. */
export interface StoreProduct {
  slug: string;
  name: string;
  description: string;
  category: string;
  categoryName: string;
  price: number;
  compareAtPrice: number | null;
  pack: string;
  badge: string | null;
  keywords: string;
  images: string[];
}

export interface StoreCategory {
  slug: string;
  name: string;
}

export interface StoreDeliveryZone {
  id: number;
  name: string;
  charge: number;
  freeDeliveryAbove: number | null;
}

export const MAX_QUANTITY = 99;

/** Delivery charge for a zone and subtotal (free above the threshold, if set). */
export function deliveryChargeFor(zone: Pick<StoreDeliveryZone, 'charge' | 'freeDeliveryAbove'>, subtotal: number): number {
  return zone.freeDeliveryAbove !== null && subtotal >= zone.freeDeliveryAbove ? 0 : zone.charge;
}
