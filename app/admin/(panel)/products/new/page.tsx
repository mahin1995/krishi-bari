import { createProductAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { listCategories } from '@/lib/services/catalog-admin';
import { ProductFields } from '../ProductFields';

export default async function NewProductPage() {
  const categories = await listCategories();
  return (
    <>
      <h1>New product</h1>
      <ActionForm action={createProductAction} className="card">
        <ProductFields categories={categories} />
        <h2 style={{ marginTop: 18 }}>Opening stock (optional)</h2>
        <div className="form-grid">
          <label>Quantity on hand<input name="openingQty" type="number" min={0} step={1} defaultValue={0} /></label>
          <label>Cost price per unit (৳)<input name="openingCost" type="number" min={0} step="0.01" defaultValue={0} /></label>
        </div>
        <div className="form-actions"><SubmitButton>Create product</SubmitButton></div>
      </ActionForm>
    </>
  );
}
