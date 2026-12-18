import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { deletePurchaseAction, recordPurchaseAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { PurchaseItems } from '@/components/admin/PurchaseItems';
import { PurchasePaidField } from '@/components/admin/PurchasePaidField';
import { DeletedNote, ShowDeletedToggle, SoftDeleteForm } from '@/components/admin/SoftDelete';
import { StockHelp } from '@/components/admin/StockHelp';
import { tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listVendors } from '@/lib/services/catalog-admin';
import { listPurchases } from '@/lib/services/inventory';
import { listAdminProducts } from '@/lib/services/products-admin';
import { dhakaToday } from '@/lib/services/reports';

export const metadata = { title: 'ক্রয়' };

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  await requireRole(MANAGEMENT);
  const showDeleted = (await searchParams).deleted === '1';
  const [vendors, products, purchases] = await Promise.all([listVendors(), listAdminProducts(), listPurchases(showDeleted)]);
  return (
    <>
      <PageHeader icon="purchase" title="ক্রয় (বাইরে থেকে কেনা)" subtitle="সরবরাহকারীর কাছ থেকে কেনা মাল লিখুন: স্টক বাড়বে, গড় ক্রয়মূল্য নতুন করে হিসাব হবে।" />
      <StockHelp />
      {vendors.length === 0 ? (
        <p className="card">আগে <Link href="/admin/vendors">সরবরাহকারী</Link> পাতায় একজন সরবরাহকারী যোগ করুন।</p>
      ) : (
        <ActionForm action={recordPurchaseAction} className="card" resetOnSuccess>
          <h2>নতুন ক্রয় লিখুন</h2>
          <div className="form-grid">
            <label>সরবরাহকারী
              <select name="vendorId" required defaultValue="">
                <option value="" disabled>বেছে নিন…</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </label>
            <label>তারিখ<input name="purchaseDate" type="date" required defaultValue={dhakaToday()} /></label>
            <label className="wide">নোট<input name="note" maxLength={500} /></label>
          </div>
          <PurchaseItems products={products.map((p) => ({ id: p.id, name: p.name, avgCostPrice: p.avgCostPrice }))} />
          <PurchasePaidField />
          <p className="muted">সংরক্ষণ করলে পরিমাণটা স্টকে যোগ হবে আর প্রতিটি পণ্যের গড় ক্রয়মূল্য নতুন করে হিসাব হবে। যা দিলেন শুধু সেটাই ক্যাশ থেকে বাদ যাবে; বাকিটা <Link href="/admin/payables">সরবরাহকারীর বাকি</Link>-তে উঠবে।</p>
          <SubmitButton>ক্রয় সংরক্ষণ করুন</SubmitButton>
        </ActionForm>
      )}
      <div className="page-head">
        <h2 style={{ margin: 0 }}>সাম্প্রতিক ক্রয়</h2>
        <ShowDeletedToggle showing={showDeleted} href={(d) => (d ? '/admin/purchases?deleted=1' : '/admin/purchases')} />
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>#</th><th>তারিখ</th><th>সরবরাহকারী</th><th>পণ্য (পরিমাণ @ দাম)</th><th className="num">মোট</th><th>টাকা</th><th>নোট</th><th>লিখেছেন</th><th></th></tr></thead>
          <tbody>
            {purchases.length === 0 && <tr><td colSpan={9} className="muted">এখনো কোনো ক্রয় নেই।</td></tr>}
            {purchases.map((p) => (
              <tr key={p.id} className={p.deleted ? 'deleted' : undefined}>
                <td>#{p.id}</td><td>{p.date}</td><td><Link href={`/admin/payables/${p.vendorId}`}>{p.vendor}</Link></td><td className="wrap">{p.items}</td><td className="num">{tk(p.total)}</td>
                <td>{p.paid >= p.total ? <span className="badge OPEN">পরিশোধিত</span>
                  : <span className="badge low" title={`দেওয়া ${tk(p.paid)}`}>বাকি {tk(p.total - p.paid)}</span>}</td>
                <td className="wrap">{p.note}</td><td>{p.createdBy}</td>
                <td>{p.deleted ? <DeletedNote reason={p.deleteReason} by={p.deletedBy} /> : <SoftDeleteForm action={deletePurchaseAction} id={p.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
