import { saveZoneAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { listZones } from '@/lib/services/catalog-admin';

type Zone = Awaited<ReturnType<typeof listZones>>[number];

function ZoneFields({ z }: { z?: Zone }) {
  return (
    <div className="form-grid">
      {z && <input type="hidden" name="id" value={z.id} />}
      <label>Name<input name="name" required maxLength={100} defaultValue={z?.name} placeholder="ঢাকা শহর" /></label>
      <label>Charge (৳)<input name="charge" type="number" min={0} step="0.01" required defaultValue={z?.charge} /></label>
      <label>Free delivery above (৳, optional)<input name="freeDeliveryAbove" type="number" min={0} step="0.01" defaultValue={z?.freeDeliveryAbove ?? ''} /></label>
      <label>Sort order<input name="sortOrder" type="number" step={1} defaultValue={z?.sortOrder ?? 0} /></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={z?.active ?? true} /> Active at checkout</label>
    </div>
  );
}

export default async function ZonesPage() {
  const zones = await listZones();
  return (
    <>
      <h1>Delivery zones</h1>
      <p className="muted">Charges shown at checkout come from here. Existing orders keep the charge they were placed with.</p>
      {zones.map((z) => (
        <ActionForm key={z.id} action={saveZoneAction} className="card">
          <ZoneFields z={z} />
          <div className="form-actions"><SubmitButton className="btn">Save</SubmitButton></div>
        </ActionForm>
      ))}
      <ActionForm action={saveZoneAction} className="card" resetOnSuccess>
        <h2>Add zone</h2>
        <ZoneFields />
        <div className="form-actions"><SubmitButton>Add zone</SubmitButton></div>
      </ActionForm>
    </>
  );
}
