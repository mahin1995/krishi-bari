import 'server-only';
import { revalidatePath } from 'next/cache';
import { db } from './db';
import { exportCatalogToJson } from './product-repo';

/** Refresh storefront pages after catalog changes and keep the JSON backup in sync. */
export async function catalogChanged(): Promise<void> {
  revalidatePath('/', 'layout');
  // Vercel's filesystem is read-only at runtime; there, run `npm run db:export` instead.
  if (process.env.VERCEL) return;
  try {
    await exportCatalogToJson(db);
  } catch (error) {
    console.warn('[backup] JSON export failed', error);
  }
}
