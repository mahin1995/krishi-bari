import type { listCategories } from '@/lib/services/catalog-admin';

interface Values {
  name?: string; slug?: string; description?: string; categoryId?: number | null; sellingPrice?: number; compareAtPrice?: number | null;
  packSize?: string; badge?: string | null; keywords?: string; lowStockThreshold?: number; sortOrder?: number; active?: boolean;
}

/** Shared create/edit product fields (server-rendered inside an ActionForm). */
export function ProductFields({ values = {}, categories }: { values?: Values; categories: Awaited<ReturnType<typeof listCategories>> }) {
  return (
    <div className="form-grid">
      <label>Name<input name="name" required maxLength={200} defaultValue={values.name} /></label>
      <label>Slug (URL)<input name="slug" required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="e.g. mustard-oil" defaultValue={values.slug} /></label>
      <label>Category
        <select name="categoryId" defaultValue={values.categoryId ?? ''}>
          <option value="">— None —</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? '' : ' (inactive)'}</option>)}
        </select>
      </label>
      <label>Pack size<input name="packSize" maxLength={100} placeholder="২৫০ গ্রাম" defaultValue={values.packSize} /></label>
      <label>Selling price (৳)<input name="sellingPrice" type="number" min={0} step="0.01" required defaultValue={values.sellingPrice} /></label>
      <label>Old price (৳, shown struck through)<input name="compareAtPrice" type="number" min={0} step="0.01" defaultValue={values.compareAtPrice ?? ''} /></label>
      <label>Badge<input name="badge" maxLength={50} defaultValue={values.badge ?? ''} /></label>
      <label>Low-stock alert at<input name="lowStockThreshold" type="number" min={0} step={1} defaultValue={values.lowStockThreshold ?? 5} /></label>
      <label>Sort order<input name="sortOrder" type="number" step={1} defaultValue={values.sortOrder ?? 0} /></label>
      <label className="wide">Search keywords<input name="keywords" maxLength={500} defaultValue={values.keywords} /></label>
      <label className="wide">Description<textarea name="description" maxLength={5000} defaultValue={values.description} /></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={values.active ?? true} /> Visible in shop</label>
      <label className="wide">Add images (JPEG/PNG/WebP, max 4 MB each, up to 8)<input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple /></label>
    </div>
  );
}
