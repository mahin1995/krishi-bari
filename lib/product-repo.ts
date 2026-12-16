/** Product / category / zone persistence in PostgreSQL (server and CLI only). */
import type { Queryable } from './db';
import { num, numOrNull } from './db';
import {
  CategoryRecordSchema, DeliveryZoneRecordSchema, ProductRecordSchema,
  type CategoryRecord, type DeliveryZoneRecord, type ProductRecord,
} from './schemas';

interface ProductRow {
  id: number;
  slug: string;
  name: string;
  description: string;
  category_slug: string | null;
  selling_price: string;
  compare_at_price: string | null;
  avg_cost_price: string;
  stock_qty: number;
  low_stock_threshold: number;
  pack_size: string;
  badge: string | null;
  keywords: string;
  sort_order: number;
  active: boolean;
  images: { url: string; isPrimary: boolean }[];
}

/** One round trip: images are aggregated per product inside the query (no N+1). */
const PRODUCT_SELECT = `
  SELECT p.id, p.slug, p.name, p.description, c.slug AS category_slug,
         p.selling_price, p.compare_at_price, p.avg_cost_price, p.stock_qty, p.low_stock_threshold,
         p.pack_size, p.badge, p.keywords, p.sort_order, p.active,
         COALESCE((SELECT json_agg(json_build_object('url', i.url, 'isPrimary', i.is_primary)
                                   ORDER BY i.is_primary DESC, i.sort_order, i.id)
                     FROM product_images i WHERE i.product_id = p.id), '[]'::json) AS images
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id`;

const toRecord = (row: ProductRow): ProductRecord =>
  ProductRecordSchema.parse({
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category_slug ?? 'uncategorized',
    sellingPrice: num(row.selling_price),
    compareAtPrice: numOrNull(row.compare_at_price),
    avgCostPrice: num(row.avg_cost_price),
    stockQty: row.stock_qty,
    lowStockThreshold: row.low_stock_threshold,
    packSize: row.pack_size,
    badge: row.badge,
    keywords: row.keywords,
    sortOrder: row.sort_order,
    active: row.active,
    images: row.images,
  });

export async function fetchProductRecords(q: Queryable, opts: { includeInactive?: boolean } = {}): Promise<ProductRecord[]> {
  const where = opts.includeInactive ? '' : ' WHERE p.active';
  const rows = await q.query<ProductRow>(`${PRODUCT_SELECT}${where} ORDER BY p.sort_order, p.id`);
  return rows.map(toRecord);
}

export async function fetchProductRecordBySlug(q: Queryable, slug: string): Promise<ProductRecord | null> {
  const rows = await q.query<ProductRow>(`${PRODUCT_SELECT} WHERE p.slug = $1 AND p.active`, [slug]);
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function fetchCategoryRecords(q: Queryable, opts: { includeInactive?: boolean } = {}): Promise<CategoryRecord[]> {
  const rows = await q.query<{ slug: string; name: string; active: boolean; sort_order: number }>(
    `SELECT slug, name, active, sort_order FROM categories ${opts.includeInactive ? '' : 'WHERE active'} ORDER BY sort_order, id`,
  );
  return rows.map((r) => CategoryRecordSchema.parse({ slug: r.slug, name: r.name, active: r.active, sortOrder: r.sort_order }));
}

export async function fetchDeliveryZoneRecords(q: Queryable, opts: { includeInactive?: boolean } = {}): Promise<DeliveryZoneRecord[]> {
  const rows = await q.query<{ id: number; name: string; charge: string; free_delivery_above: string | null; active: boolean; sort_order: number }>(
    `SELECT id, name, charge, free_delivery_above, active, sort_order FROM delivery_zones
      ${opts.includeInactive ? '' : 'WHERE active'} ORDER BY sort_order, id`,
  );
  return rows.map((r) => DeliveryZoneRecordSchema.parse({
    id: r.id, name: r.name, charge: num(r.charge), freeDeliveryAbove: numOrNull(r.free_delivery_above), active: r.active, sortOrder: r.sort_order,
  }));
}

/**
 * Idempotent upsert of JSON records (used by the seed script).
 * Stock and average cost are only set when a product is first inserted;
 * afterwards they change only through purchases, orders and adjustments,
 * so re-running the seed never rewrites inventory.
 */
export async function upsertCatalog(
  tx: Queryable,
  data: { categories: CategoryRecord[]; products: ProductRecord[]; zones: DeliveryZoneRecord[] },
): Promise<void> {
  await tx.query(
    `INSERT INTO categories (slug, name, active, sort_order)
     SELECT r.slug, r.name, r.active, r."sortOrder"
       FROM jsonb_to_recordset($1::jsonb) AS r(slug text, name text, active boolean, "sortOrder" int)
     ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, active = EXCLUDED.active, sort_order = EXCLUDED.sort_order`,
    [JSON.stringify(data.categories)],
  );

  await tx.query(
    `INSERT INTO products (slug, name, description, category_id, selling_price, compare_at_price, avg_cost_price,
                           stock_qty, low_stock_threshold, pack_size, badge, keywords, sort_order, active)
     SELECT r.slug, r.name, r.description, c.id, r."sellingPrice", r."compareAtPrice", r."avgCostPrice",
            r."stockQty", r."lowStockThreshold", r."packSize", r.badge, r.keywords, r."sortOrder", r.active
       FROM jsonb_to_recordset($1::jsonb) AS r(slug text, name text, description text, category text,
              "sellingPrice" numeric, "compareAtPrice" numeric, "avgCostPrice" numeric, "stockQty" int,
              "lowStockThreshold" int, "packSize" text, badge text, keywords text, "sortOrder" int, active boolean)
       LEFT JOIN categories c ON c.slug = r.category
     ON CONFLICT (slug) DO UPDATE SET
       name = EXCLUDED.name, description = EXCLUDED.description, category_id = EXCLUDED.category_id,
       selling_price = EXCLUDED.selling_price, compare_at_price = EXCLUDED.compare_at_price,
       low_stock_threshold = EXCLUDED.low_stock_threshold, pack_size = EXCLUDED.pack_size, badge = EXCLUDED.badge,
       keywords = EXCLUDED.keywords, sort_order = EXCLUDED.sort_order, active = EXCLUDED.active, updated_at = now()`,
    [JSON.stringify(data.products)],
  );

  // Replace the image set of every seeded product with the one from JSON.
  const images = data.products.flatMap((p) =>
    p.images.map((img, index) => ({ slug: p.slug, url: img.url, isPrimary: img.isPrimary, sortOrder: index })),
  );
  await tx.query(
    `DELETE FROM product_images WHERE product_id IN (SELECT id FROM products WHERE slug = ANY($1::text[]))`,
    [data.products.map((p) => p.slug)],
  );
  await tx.query(
    `INSERT INTO product_images (product_id, url, sort_order, is_primary)
     SELECT p.id, r.url, r."sortOrder", r."isPrimary"
       FROM jsonb_to_recordset($1::jsonb) AS r(slug text, url text, "sortOrder" int, "isPrimary" boolean)
       JOIN products p ON p.slug = r.slug`,
    [JSON.stringify(images)],
  );

  // Zones keep their ids so the JSON fallback ids match the database.
  await tx.query(
    `INSERT INTO delivery_zones (id, name, charge, free_delivery_above, active, sort_order)
     SELECT r.id, r.name, r.charge, r."freeDeliveryAbove", r.active, r."sortOrder"
       FROM jsonb_to_recordset($1::jsonb) AS r(id int, name text, charge numeric, "freeDeliveryAbove" numeric, active boolean, "sortOrder" int)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, charge = EXCLUDED.charge,
       free_delivery_above = EXCLUDED.free_delivery_above, active = EXCLUDED.active, sort_order = EXCLUDED.sort_order`,
    [JSON.stringify(data.zones)],
  );
  await tx.query(`SELECT setval(pg_get_serial_sequence('delivery_zones', 'id'), GREATEST((SELECT MAX(id) FROM delivery_zones), 1))`);
}

/** Writes the current DB catalog to /data (the JSON backup). */
export async function exportCatalogToJson(q: Queryable): Promise<{ products: number }> {
  const { writeProductsToJson } = await import('./product-json');
  const [products, categories, zones] = await Promise.all([
    fetchProductRecords(q, { includeInactive: true }),
    fetchCategoryRecords(q, { includeInactive: true }),
    fetchDeliveryZoneRecords(q, { includeInactive: true }),
  ]);
  await writeProductsToJson(products, categories, zones);
  return { products: products.length };
}
