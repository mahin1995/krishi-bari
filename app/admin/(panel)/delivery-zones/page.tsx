import { saveZoneAction } from '@/app/admin/actions';
import { PageHeader } from '@/components/admin/PageHeader';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listZones } from '@/lib/services/catalog-admin';

export const metadata = { title: 'ডেলিভারি এলাকা' };

type Zone = Awaited<ReturnType<typeof listZones>>[number];

function ZoneFields({ z }: { z?: Zone }) {
  return (
    <div className="form-grid">
      {z && <input type="hidden" name="id" value={z.id} />}
      <label>নাম<input name="name" required maxLength={100} defaultValue={z?.name} placeholder="ঢাকা শহর" /></label>
      <label>চার্জ (৳)<input name="charge" type="number" min={0} step="0.01" required defaultValue={z?.charge} /></label>
      <label>এর বেশি অর্ডারে ফ্রি ডেলিভারি (৳, ঐচ্ছিক)<input name="freeDeliveryAbove" type="number" min={0} step="0.01" defaultValue={z?.freeDeliveryAbove ?? ''} /></label>
      <label>ক্রম<input name="sortOrder" type="number" step={1} defaultValue={z?.sortOrder ?? 0} /></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={z?.active ?? true} /> চেকআউটে দেখাবে</label>
    </div>
  );
}

export default async function ZonesPage() {
  await requireRole(MANAGEMENT);
  const zones = await listZones();
  return (
    <>
      <PageHeader icon="truck" title="ডেলিভারি এলাকা" subtitle="চেকআউটে কোন এলাকায় কত ডেলিভারি চার্জ, এখানে ঠিক করুন।" />
      <p className="muted">চেকআউটে ডেলিভারি চার্জ এখান থেকে আসে। আগের অর্ডারে অর্ডারের সময়ের চার্জই থাকে।</p>
      {zones.map((z) => (
        <ActionForm key={z.id} action={saveZoneAction} className="card">
          <ZoneFields z={z} />
          <div className="form-actions"><SubmitButton className="btn">সংরক্ষণ</SubmitButton></div>
        </ActionForm>
      ))}
      <ActionForm action={saveZoneAction} className="card" resetOnSuccess>
        <h2>নতুন এলাকা</h2>
        <ZoneFields />
        <div className="form-actions"><SubmitButton>যোগ করুন</SubmitButton></div>
      </ActionForm>
    </>
  );
}
