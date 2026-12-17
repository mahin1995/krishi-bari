import { saveCategoryAction } from '@/app/admin/actions';
import { PageHeader } from '@/components/admin/PageHeader';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listCategories } from '@/lib/services/catalog-admin';

export const metadata = { title: 'ক্যাটাগরি' };

type Category = Awaited<ReturnType<typeof listCategories>>[number];

function CategoryFields({ c }: { c?: Category }) {
  return (
    <div className="form-grid">
      {c && <input type="hidden" name="id" value={c.id} />}
      <label>নাম<input name="name" required maxLength={100} defaultValue={c?.name} /></label>
      <label>স্লাগ (ইংরেজিতে)<input name="slug" required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" title="শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা ও হাইফেন (-) দিন, ফাঁকা জায়গা নয়। যেমন: mustard-oil" defaultValue={c?.slug} /></label>
      <label>ক্রম<input name="sortOrder" type="number" step={1} defaultValue={c?.sort_order ?? 0} /></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> দোকানে দেখাবে</label>
    </div>
  );
}

export default async function CategoriesPage() {
  await requireRole(MANAGEMENT);
  const categories = await listCategories();
  return (
    <>
      <PageHeader icon="tag" title="ক্যাটাগরি" subtitle="দোকানে পণ্যগুলো যে ভাগে দেখায়।" />
      {categories.map((c) => (
        <ActionForm key={c.id} action={saveCategoryAction} className="card">
          <CategoryFields c={c} />
          <div className="form-actions"><SubmitButton className="btn">সংরক্ষণ</SubmitButton></div>
        </ActionForm>
      ))}
      <ActionForm action={saveCategoryAction} className="card" resetOnSuccess>
        <h2>নতুন ক্যাটাগরি</h2>
        <CategoryFields />
        <div className="form-actions"><SubmitButton>যোগ করুন</SubmitButton></div>
      </ActionForm>
    </>
  );
}
