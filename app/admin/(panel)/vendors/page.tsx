import { deleteVendorAction, saveVendorAction } from '@/app/admin/actions';
import { PageHeader } from '@/components/admin/PageHeader';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { MANAGEMENT } from '@/lib/auth/roles';
import Link from 'next/link';
import { requireRole } from '@/lib/auth/session';
import { listVendors } from '@/lib/services/catalog-admin';

export const metadata = { title: 'সরবরাহকারী ও ক্রেতা' };

type Vendor = Awaited<ReturnType<typeof listVendors>>[number];

function VendorFields({ v }: { v?: Vendor }) {
  return (
    <div className="form-grid">
      {v && <input type="hidden" name="id" value={v.id} />}
      <label>নাম<input name="name" required maxLength={200} defaultValue={v?.name} /></label>
      <label>ফোন<input name="phone" maxLength={30} defaultValue={v?.phone ?? ''} /></label>
      <label>ঠিকানা<input name="address" maxLength={500} defaultValue={v?.address ?? ''} /></label>
      <label>নোট<input name="note" maxLength={1000} defaultValue={v?.note ?? ''} /></label>
      <label>আগের বাকি (৳)<input name="openingDue" type="number" min={0} step="0.01" defaultValue={v?.openingDue || ''} placeholder="0"
        title="এই হিসাব শুরুর আগে থেকেই এই সরবরাহকারীর কাছে যত টাকা বাকি ছিল" /></label>
    </div>
  );
}

export default async function VendorsPage() {
  await requireRole(MANAGEMENT);
  const vendors = await listVendors();
  return (
    <>
      <PageHeader icon="vendor" title="সরবরাহকারী ও ক্রেতা" subtitle="যাঁদের কাছ থেকে মাল কেনেন আর যে দোকান/ব্যবসায়ীর কাছে পাইকারি বেচেন, তাঁদের তালিকা।" />
      <ActionForm action={saveVendorAction} className="card" resetOnSuccess>
        <h2>নতুন সরবরাহকারী</h2>
        <VendorFields />
        <div className="form-actions"><SubmitButton>যোগ করুন</SubmitButton></div>
      </ActionForm>
      {vendors.map((v) => (
        <section key={v.id} className="card">
          <ActionForm action={saveVendorAction}>
            <VendorFields v={v} />
            <div className="form-actions">
              <SubmitButton className="btn">সংরক্ষণ</SubmitButton>
              <span className="muted">{v.purchases}টি লেনদেন</span>
              <Link className="btn small ghost" href={`/admin/payables/${v.id}`}>খাতা ও বাকি →</Link>
            </div>
          </ActionForm>
          {v.purchases === 0 && (
            <ActionForm action={deleteVendorAction} confirm={`${v.name} মুছে ফেলবেন?`} className="form-actions">
              <input type="hidden" name="id" value={v.id} />
              <SubmitButton className="btn small danger">মুছুন</SubmitButton>
            </ActionForm>
          )}
        </section>
      ))}
    </>
  );
}
