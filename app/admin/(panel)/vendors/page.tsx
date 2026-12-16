import { deleteVendorAction, saveVendorAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { listVendors } from '@/lib/services/catalog-admin';

type Vendor = Awaited<ReturnType<typeof listVendors>>[number];

function VendorFields({ v }: { v?: Vendor }) {
  return (
    <div className="form-grid">
      {v && <input type="hidden" name="id" value={v.id} />}
      <label>Name<input name="name" required maxLength={200} defaultValue={v?.name} /></label>
      <label>Phone<input name="phone" maxLength={30} defaultValue={v?.phone ?? ''} /></label>
      <label>Address<input name="address" maxLength={500} defaultValue={v?.address ?? ''} /></label>
      <label>Note<input name="note" maxLength={1000} defaultValue={v?.note ?? ''} /></label>
    </div>
  );
}

export default async function VendorsPage() {
  const vendors = await listVendors();
  return (
    <>
      <h1>Vendors</h1>
      <ActionForm action={saveVendorAction} className="card" resetOnSuccess>
        <h2>Add vendor</h2>
        <VendorFields />
        <div className="form-actions"><SubmitButton>Add vendor</SubmitButton></div>
      </ActionForm>
      {vendors.map((v) => (
        <section key={v.id} className="card">
          <ActionForm action={saveVendorAction}>
            <VendorFields v={v} />
            <div className="form-actions">
              <SubmitButton className="btn">Save</SubmitButton>
              <span className="muted">{v.purchases} purchase(s)</span>
            </div>
          </ActionForm>
          {v.purchases === 0 && (
            <ActionForm action={deleteVendorAction} confirm={`Delete ${v.name}?`} className="form-actions">
              <input type="hidden" name="id" value={v.id} />
              <SubmitButton className="btn small danger">Delete vendor</SubmitButton>
            </ActionForm>
          )}
        </section>
      ))}
    </>
  );
}
