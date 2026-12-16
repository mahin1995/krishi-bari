import { saveCategoryAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { listCategories } from '@/lib/services/catalog-admin';

type Category = Awaited<ReturnType<typeof listCategories>>[number];

function CategoryFields({ c }: { c?: Category }) {
  return (
    <div className="form-grid">
      {c && <input type="hidden" name="id" value={c.id} />}
      <label>Name<input name="name" required maxLength={100} defaultValue={c?.name} /></label>
      <label>Slug<input name="slug" required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={c?.slug} /></label>
      <label>Sort order<input name="sortOrder" type="number" step={1} defaultValue={c?.sort_order ?? 0} /></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Shown in shop</label>
    </div>
  );
}

export default async function CategoriesPage() {
  const categories = await listCategories();
  return (
    <>
      <h1>Categories</h1>
      {categories.map((c) => (
        <ActionForm key={c.id} action={saveCategoryAction} className="card">
          <CategoryFields c={c} />
          <div className="form-actions"><SubmitButton className="btn">Save</SubmitButton></div>
        </ActionForm>
      ))}
      <ActionForm action={saveCategoryAction} className="card" resetOnSuccess>
        <h2>Add category</h2>
        <CategoryFields />
        <div className="form-actions"><SubmitButton>Add category</SubmitButton></div>
      </ActionForm>
    </>
  );
}
