/** JSON backup files in /data (server and CLI only). */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  CategoryRecordSchema, DeliveryZoneRecordSchema, ProductIndexSchema, ProductRecordSchema,
  type CategoryRecord, type DeliveryZoneRecord, type ProductRecord,
} from './schemas';

const DATA_DIR = path.join(process.cwd(), 'data');
const PRODUCTS_DIR = path.join(DATA_DIR, 'products');

const readJson = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, 'utf8'));
const writeJson = (file: string, value: unknown) => writeFile(file, JSON.stringify(value, null, 2) + '\n', 'utf8');

export async function readProductsFromJson(): Promise<ProductRecord[]> {
  const { slugs } = ProductIndexSchema.parse(await readJson(path.join(PRODUCTS_DIR, 'index.json')));
  const records = await Promise.all(
    slugs.map(async (slug) => ProductRecordSchema.parse(await readJson(path.join(PRODUCTS_DIR, `${slug}.json`)))),
  );
  return records.sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function readCategoriesFromJson(): Promise<CategoryRecord[]> {
  return z.array(CategoryRecordSchema).parse(await readJson(path.join(DATA_DIR, 'categories.json')));
}

export async function readDeliveryZonesFromJson(): Promise<DeliveryZoneRecord[]> {
  return z.array(DeliveryZoneRecordSchema).parse(await readJson(path.join(DATA_DIR, 'delivery-zones.json')));
}

export async function writeProductsToJson(products: ProductRecord[], categories: CategoryRecord[], zones: DeliveryZoneRecord[]) {
  await mkdir(PRODUCTS_DIR, { recursive: true });
  await Promise.all(products.map((p) => writeJson(path.join(PRODUCTS_DIR, `${p.slug}.json`), ProductRecordSchema.parse(p))));
  await writeJson(path.join(PRODUCTS_DIR, 'index.json'), { slugs: products.map((p) => p.slug) });
  await writeJson(path.join(DATA_DIR, 'categories.json'), categories);
  await writeJson(path.join(DATA_DIR, 'delivery-zones.json'), zones);
}
