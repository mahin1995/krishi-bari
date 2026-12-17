import 'server-only';
import { z } from 'zod';
import { bool, str, zId, zMoney } from '@/lib/admin/form';
import { db, num, numOrNull, UserFacingError, withTransaction } from '@/lib/db';
import { imageSize } from '@/lib/image-size';
import { MAX_PRODUCT_IMAGES, PRODUCT_IMAGE } from '@/lib/product-image';
import { getStorage } from '@/lib/storage';

export const ProductFormSchema = z.object({
  name: z.string().min(1).max(200),
  slug: z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা ও হাইফেন (-) দিন, যেমন: mustard-oil'),
  description: z.string().max(5000).default(''),
  categoryId: zId.nullable(),
  sellingPrice: zMoney,
  compareAtPrice: zMoney.nullable(),
  packSize: z.string().max(100).default(''),
  badge: z.string().max(50).nullable(),
  keywords: z.string().max(500).default(''),
  lowStockThreshold: z.coerce.number().int().min(0).max(100000).default(5),
  sortOrder: z.coerce.number().int().default(0),
  active: z.boolean(),
});
export type ProductForm = z.infer<typeof ProductFormSchema>;

export function parseProductForm(fd: FormData): ProductForm {
  return ProductFormSchema.parse({
    name: str(fd, 'name'),
    slug: str(fd, 'slug')?.toLowerCase(),
    description: str(fd, 'description'),
    categoryId: str(fd, 'categoryId') ?? null,
    sellingPrice: str(fd, 'sellingPrice'),
    compareAtPrice: str(fd, 'compareAtPrice') ?? null,
    packSize: str(fd, 'packSize'),
    badge: str(fd, 'badge') ?? null,
    keywords: str(fd, 'keywords'),
    lowStockThreshold: str(fd, 'lowStockThreshold'),
    sortOrder: str(fd, 'sortOrder'),
    active: bool(fd, 'active'),
  });
}

export const imageFiles = (fd: FormData): File[] =>
  fd.getAll('images').filter((f): f is File => f instanceof File && f.size > 0).slice(0, MAX_PRODUCT_IMAGES);

/** Product photos must be cropped to the shop's shape (the admin form crops them before upload). */
async function assertProductShape(file: File) {
  const size = imageSize(new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer()));
  if (!size || !size.width || !size.height) throw new UserFacingError(`${file.name}: ছবির মাপ পড়া যায়নি`);
  if (Math.abs(size.width / size.height - PRODUCT_IMAGE.ratio) > 0.02) {
    throw new UserFacingError(`${file.name}: ছবি ${PRODUCT_IMAGE.label} মাপে কেটে দিন (এখন ${size.width}×${size.height})`);
  }
}

async function uploadAll(files: File[]): Promise<string[]> {
  if (!files.length) return [];
  for (const f of files) await assertProductShape(f);
  const storage = getStorage();
  return Promise.all(files.map((f) => storage.upload(f, 'products')));
}

async function removeAll(urls: string[]) {
  if (!urls.length) return;
  const storage = getStorage();
  await Promise.all(urls.map((u) => storage.remove(u)));
}

const PRODUCT_VALUES = (d: ProductForm) => [
  d.slug, d.name, d.description, d.categoryId, d.sellingPrice, d.compareAtPrice, d.packSize, d.badge, d.keywords, d.lowStockThreshold, d.sortOrder, d.active,
];

export async function createProduct(d: ProductForm, files: File[], opening: { qty: number; cost: number }): Promise<number> {
  const urls = await uploadAll(files); // upload first; clean up if the transaction fails
  try {
    return await withTransaction(async (tx) => {
      const [row] = await tx.query<{ id: number }>(
        `INSERT INTO products (slug, name, description, category_id, selling_price, compare_at_price, pack_size, badge, keywords,
                               low_stock_threshold, sort_order, active, stock_qty, avg_cost_price)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [...PRODUCT_VALUES(d), opening.qty, opening.cost],
      );
      if (opening.qty > 0) {
        await tx.query(
          `INSERT INTO stock_movements (product_id, type, qty, ref_type, note) VALUES ($1, 'ADJUST', $2, 'OPENING', 'শুরুর স্টক')`,
          [row.id, opening.qty],
        );
      }
      await insertImages(tx, row.id, urls, true);
      return row.id;
    });
  } catch (error) {
    await removeAll(urls);
    throw error;
  }
}

export async function updateProduct(id: number, d: ProductForm, files: File[]): Promise<void> {
  const urls = await uploadAll(files);
  try {
    await withTransaction(async (tx) => {
      const rows = await tx.query(
        `UPDATE products SET slug=$1, name=$2, description=$3, category_id=$4, selling_price=$5, compare_at_price=$6, pack_size=$7,
                badge=$8, keywords=$9, low_stock_threshold=$10, sort_order=$11, active=$12, updated_at=now()
          WHERE id=$13 RETURNING id`,
        [...PRODUCT_VALUES(d), id],
      );
      if (!rows.length) throw new UserFacingError('পণ্য পাওয়া যায়নি');
      const [{ count }] = await tx.query<{ count: number }>('SELECT count(*)::int AS count FROM product_images WHERE product_id = $1', [id]);
      if (count + urls.length > MAX_PRODUCT_IMAGES) {
        throw new UserFacingError(`একটি পণ্যে সর্বোচ্চ ${MAX_PRODUCT_IMAGES}টি ছবি; এখন আছে ${count}টি, আর ${MAX_PRODUCT_IMAGES - count}টি যোগ করা যাবে`);
      }
      await insertImages(tx, id, urls, count === 0);
    });
  } catch (error) {
    await removeAll(urls);
    throw error;
  }
}

async function insertImages(tx: { query: typeof db.query }, productId: number, urls: string[], firstIsPrimary: boolean) {
  if (!urls.length) return;
  await tx.query(
    `INSERT INTO product_images (product_id, url, sort_order, is_primary)
     SELECT $1, u.url,
            COALESCE((SELECT MAX(sort_order) + 1 FROM product_images WHERE product_id = $1), 0) + u.ord::int - 1,
            $3 AND u.ord = 1
       FROM unnest($2::text[]) WITH ORDINALITY AS u(url, ord)`,
    [productId, urls, firstIsPrimary],
  );
}

export async function setProductActive(id: number, active: boolean) {
  await db.query('UPDATE products SET active = $2, updated_at = now() WHERE id = $1', [id, active]);
}

export async function setPrimaryImage(productId: number, imageId: number) {
  await withTransaction(async (tx) => {
    // Unset first: a partial unique index allows only one primary per product.
    await tx.query('UPDATE product_images SET is_primary = false WHERE product_id = $1 AND is_primary', [productId]);
    const rows = await tx.query('UPDATE product_images SET is_primary = true WHERE id = $1 AND product_id = $2 RETURNING id', [imageId, productId]);
    if (!rows.length) throw new UserFacingError('ছবি পাওয়া যায়নি');
  });
}

export async function deleteImage(productId: number, imageId: number) {
  const url = await withTransaction(async (tx) => {
    const [img] = await tx.query<{ url: string; is_primary: boolean }>(
      'DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING url, is_primary',
      [imageId, productId],
    );
    if (!img) throw new UserFacingError('ছবি পাওয়া যায়নি');
    if (img.is_primary) {
      await tx.query(
        `UPDATE product_images SET is_primary = true
          WHERE id = (SELECT id FROM product_images WHERE product_id = $1 ORDER BY sort_order, id LIMIT 1)`,
        [productId],
      );
    }
    return img.url;
  });
  await getStorage().remove(url).catch(() => undefined);
}

export interface AdminProductRow {
  id: number;
  slug: string;
  name: string;
  categoryName: string | null;
  sellingPrice: number;
  compareAtPrice: number | null;
  avgCostPrice: number;
  stockQty: number;
  lowStockThreshold: number;
  active: boolean;
  image: string | null;
}

export async function listAdminProducts(): Promise<AdminProductRow[]> {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT p.id, p.slug, p.name, c.name AS category_name, p.selling_price, p.compare_at_price, p.avg_cost_price,
            p.stock_qty, p.low_stock_threshold, p.active,
            (SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY is_primary DESC, sort_order, id LIMIT 1) AS image
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
      ORDER BY p.active DESC, p.sort_order, p.id`,
  );
  return rows.map((r) => ({
    id: r.id as number, slug: r.slug as string, name: r.name as string, categoryName: r.category_name as string | null,
    sellingPrice: num(r.selling_price), compareAtPrice: numOrNull(r.compare_at_price), avgCostPrice: num(r.avg_cost_price),
    stockQty: r.stock_qty as number, lowStockThreshold: r.low_stock_threshold as number, active: r.active as boolean, image: r.image as string | null,
  }));
}

export async function getAdminProduct(id: number) {
  const [row] = await db.query<Record<string, unknown>>(
    `SELECT p.*, COALESCE((SELECT json_agg(json_build_object('id', i.id, 'url', i.url, 'isPrimary', i.is_primary) ORDER BY i.sort_order, i.id)
                            FROM product_images i WHERE i.product_id = p.id), '[]'::json) AS images
       FROM products p WHERE p.id = $1`,
    [id],
  );
  if (!row) return null;
  return {
    id: row.id as number, slug: row.slug as string, name: row.name as string, description: row.description as string,
    categoryId: row.category_id as number | null, sellingPrice: num(row.selling_price), compareAtPrice: numOrNull(row.compare_at_price),
    avgCostPrice: num(row.avg_cost_price), stockQty: row.stock_qty as number, packSize: row.pack_size as string,
    badge: row.badge as string | null, keywords: row.keywords as string, lowStockThreshold: row.low_stock_threshold as number,
    sortOrder: row.sort_order as number, active: row.active as boolean,
    images: row.images as { id: number; url: string; isPrimary: boolean }[],
  };
}
