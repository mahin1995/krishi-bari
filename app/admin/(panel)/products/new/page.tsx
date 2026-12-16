import { createProductAction } from '@/app/admin/actions';
import { PageHeader } from '@/components/admin/PageHeader';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listCategories } from '@/lib/services/catalog-admin';

export const metadata = { title: 'নতুন পণ্য' };
import { ProductFields } from '../ProductFields';

export default async function NewProductPage() {
  await requireRole(MANAGEMENT);
  const categories = await listCategories();
  return (
    <>
      <PageHeader icon="products" title="নতুন পণ্য" subtitle="নাম, দাম আর ছবি দিন। দোকানে সাথে সাথে দেখা যাবে।" />
      <ActionForm action={createProductAction} className="card">
        <ProductFields categories={categories} />
        <h2 style={{ marginTop: 18 }}>শুরুর স্টক (ঐচ্ছিক)</h2>
        <div className="form-grid">
          <label>হাতে আছে (পরিমাণ)<input name="openingQty" type="number" min={0} step={1} defaultValue={0} /></label>
          <label>প্রতি ইউনিটের ক্রয়মূল্য (৳)<input name="openingCost" type="number" min={0} step="0.01" defaultValue={0} /></label>
        </div>
        <div className="form-actions"><SubmitButton>পণ্য তৈরি করুন</SubmitButton></div>
      </ActionForm>
    </>
  );
}
