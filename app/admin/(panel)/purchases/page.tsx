import Link from 'next/link';
import { recordPurchaseAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { PurchaseItems } from '@/components/admin/PurchaseItems';
import { tk } from '@/lib/admin/format';
import { listVendors } from '@/lib/services/catalog-admin';
import { listPurchases } from '@/lib/services/inventory';
import { listAdminProducts } from '@/lib/services/products-admin';
import { dhakaToday } from '@/lib/services/reports';

export default async function PurchasesPage() {
  const [vendors, products, purchases] = await Promise.all([listVendors(), listAdminProducts(), listPurchases()]);
  return (
    <>
      <h1>Purchases</h1>
      {vendors.length === 0 ? (
        <p className="card">Add a vendor first on the <Link href="/admin/vendors">Vendors</Link> page.</p>
      ) : (
        <ActionForm action={recordPurchaseAction} className="card" resetOnSuccess>
          <h2>Record a purchase</h2>
          <div className="form-grid">
            <label>Vendor
              <select name="vendorId" required defaultValue="">
                <option value="" disabled>Choose…</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </label>
            <label>Date<input name="purchaseDate" type="date" required defaultValue={dhakaToday()} /></label>
            <label className="wide">Note<input name="note" maxLength={500} /></label>
          </div>
          <PurchaseItems products={products.map((p) => ({ id: p.id, name: p.name, avgCostPrice: p.avgCostPrice }))} />
          <p className="muted">Saving adds the quantity to stock and recalculates each product’s weighted average cost.</p>
          <SubmitButton>Save purchase</SubmitButton>
        </ActionForm>
      )}
      <h2>Recent purchases</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>#</th><th>Date</th><th>Vendor</th><th>Items (qty @ price)</th><th className="num">Total</th><th>Note</th></tr></thead>
          <tbody>
            {purchases.length === 0 && <tr><td colSpan={6} className="muted">No purchases yet.</td></tr>}
            {purchases.map((p) => (
              <tr key={p.id}><td>#{p.id}</td><td>{p.date}</td><td>{p.vendor}</td><td className="wrap">{p.items}</td><td className="num">{tk(p.total)}</td><td className="wrap">{p.note}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
