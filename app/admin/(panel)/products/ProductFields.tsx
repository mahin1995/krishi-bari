import { ImageCropInput } from '@/components/admin/ImageCropInput';
import { MAX_PRODUCT_IMAGES } from '@/lib/product-image';
import type { listCategories } from '@/lib/services/catalog-admin';

interface Values {
  name?: string; slug?: string; description?: string; categoryId?: number | null; sellingPrice?: number; compareAtPrice?: number | null;
  packSize?: string; badge?: string | null; keywords?: string; lowStockThreshold?: number; sortOrder?: number; active?: boolean;
}

/** Shared create/edit product fields (server-rendered inside an ActionForm). */
export function ProductFields({ values = {}, categories, imageCount = 0 }: { values?: Values; categories: Awaited<ReturnType<typeof listCategories>>; imageCount?: number }) {
  return (
    <div className="form-grid">
      <label>নাম<input name="name" required maxLength={200} defaultValue={values.name} /></label>
      <label>স্লাগ (URL, ইংরেজিতে)<input name="slug" required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা ও হাইফেন (-) দিন, ফাঁকা জায়গা নয়। যেমন: mustard-oil" placeholder="যেমন mustard-oil" defaultValue={values.slug} /></label>
      <label>ক্যাটাগরি
        <select name="categoryId" defaultValue={values.categoryId ?? ''}>
          <option value="">— নেই —</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? '' : ' (বন্ধ)'}</option>)}
        </select>
      </label>
      <label>প্যাকের মাপ<input name="packSize" maxLength={100} placeholder="২৫০ গ্রাম" defaultValue={values.packSize} /></label>
      <label>বিক্রয়মূল্য (৳)<input name="sellingPrice" type="number" min={0} step="0.01" required defaultValue={values.sellingPrice} /></label>
      <label>আগের দাম (৳, কেটে দেখানো হবে)<input name="compareAtPrice" type="number" min={0} step="0.01" defaultValue={values.compareAtPrice ?? ''} /></label>
      <label>ব্যাজ<input name="badge" maxLength={50} defaultValue={values.badge ?? ''} /></label>
      <label>স্টক কমের সতর্কসীমা<input name="lowStockThreshold" type="number" min={0} step={1} defaultValue={values.lowStockThreshold ?? 5} /></label>
      <label>ক্রম<input name="sortOrder" type="number" step={1} defaultValue={values.sortOrder ?? 0} /></label>
      <label className="wide">খোঁজার শব্দ<input name="keywords" maxLength={500} defaultValue={values.keywords} /></label>
      <label className="wide">বিবরণ<textarea name="description" maxLength={5000} defaultValue={values.description} /></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={values.active ?? true} /> দোকানে দেখাবে</label>
      <ImageCropInput max={Math.max(0, MAX_PRODUCT_IMAGES - imageCount)} />
    </div>
  );
}
