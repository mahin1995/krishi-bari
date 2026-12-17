import 'server-only';
import { db, UserFacingError } from '@/lib/db';
import { getStorage } from '@/lib/storage';
import { dhakaToday } from './reports';

export interface PromoForm {
  title: string; body: string | null; buttonText: string | null; buttonLink: string | null;
  couponId: number | null; startsOn: string | null; endsOn: string | null; active: boolean;
}
export interface StorePromo {
  id: number; version: string; title: string; body: string | null; imageUrl: string | null;
  buttonText: string | null; buttonLink: string | null; couponCode: string | null;
}

export async function listPromos() {
  return db.query<{ id: number; title: string; body: string | null; image_url: string | null; button_text: string | null; button_link: string | null;
    coupon_id: number | null; coupon_code: string | null; starts_on: string | null; ends_on: string | null; active: boolean }>(
    `SELECT p.id, p.title, p.body, p.image_url, p.button_text, p.button_link, p.coupon_id, c.code AS coupon_code,
            p.starts_on::text, p.ends_on::text, p.active
       FROM promos p LEFT JOIN coupons c ON c.id = p.coupon_id ORDER BY p.active DESC, p.id DESC`,
  );
}

export async function savePromo(id: number | null, d: PromoForm, image: File | null, removeImage: boolean): Promise<void> {
  if (d.startsOn && d.endsOn && d.endsOn < d.startsOn) throw new UserFacingError('শেষের তারিখ শুরুর আগে হতে পারে না');
  const [old] = id === null ? [] : await db.query<{ image_url: string | null }>('SELECT image_url FROM promos WHERE id = $1', [id]);
  if (id !== null && !old) throw new UserFacingError('অফারটি পাওয়া যায়নি');
  const storage = getStorage();
  const newUrl = image ? await storage.upload(image, 'promos') : null;
  const imageUrl = newUrl ?? (removeImage ? null : old?.image_url ?? null);
  const values = [d.title, d.body, imageUrl, d.buttonText, d.buttonLink, d.couponId, d.startsOn, d.endsOn, d.active];
  try {
    if (id === null) {
      await db.query(
        `INSERT INTO promos (title, body, image_url, button_text, button_link, coupon_id, starts_on, ends_on, active) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        values,
      );
    } else {
      await db.query(
        `UPDATE promos SET title = $2, body = $3, image_url = $4, button_text = $5, button_link = $6, coupon_id = $7, starts_on = $8, ends_on = $9,
                active = $10, updated_at = now() WHERE id = $1`,
        [id, ...values],
      );
    }
  } catch (e) {
    if (newUrl) await storage.remove(newUrl).catch(() => undefined);
    throw e;
  }
  if (old?.image_url && old.image_url !== imageUrl) await storage.remove(old.image_url).catch(() => undefined);
}

export async function deletePromo(id: number): Promise<void> {
  const [row] = await db.query<{ image_url: string | null }>('DELETE FROM promos WHERE id = $1 RETURNING image_url', [id]);
  if (!row) throw new UserFacingError('অফারটি পাওয়া যায়নি');
  if (row.image_url) await getStorage().remove(row.image_url).catch(() => undefined);
}

/** The newest active offer running today, for the storefront pop-up. Never throws. */
export async function getActivePromo(): Promise<StorePromo | null> {
  try {
    const today = dhakaToday();
    const [p] = await db.query<{ id: number; updated_at: Date; title: string; body: string | null; image_url: string | null; button_text: string | null; button_link: string | null; code: string | null }>(
      `SELECT p.id, p.updated_at, p.title, p.body, p.image_url, p.button_text, p.button_link, c.code
         FROM promos p LEFT JOIN coupons c ON c.id = p.coupon_id AND c.active
        WHERE p.active AND (p.starts_on IS NULL OR p.starts_on <= $1::date) AND (p.ends_on IS NULL OR p.ends_on >= $1::date)
        ORDER BY p.updated_at DESC LIMIT 1`,
      [today],
    );
    if (!p) return null;
    return {
      id: p.id, version: `${p.id}-${new Date(p.updated_at).getTime()}`, title: p.title, body: p.body, imageUrl: p.image_url,
      buttonText: p.button_text, buttonLink: p.button_link, couponCode: p.code,
    };
  } catch (error) {
    console.warn('[promo] could not load the offer', error);
    return null;
  }
}
