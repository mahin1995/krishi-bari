import Link from 'next/link';
import { deleteWholesaleAction, recordWholesaleAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { ClosedMonthNote, MonthPicker } from '@/components/admin/MonthPicker';
import { PageHeader } from '@/components/admin/PageHeader';
import { PurchaseItems } from '@/components/admin/PurchaseItems';
import { DeletedNote, ShowDeletedToggle, SoftDeleteForm } from '@/components/admin/SoftDelete';
import { monthLabel, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listVendors } from '@/lib/services/catalog-admin';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { getMonthClosing } from '@/lib/services/months';
import { listAdminProducts } from '@/lib/services/products-admin';
import { dhakaToday } from '@/lib/services/reports';
import { listWholesale } from '@/lib/services/stock-out';

export const metadata = { title: 'পাইকারি বিক্রি' };

export default async function WholesalePage({ searchParams }: { searchParams: Promise<{ month?: string; deleted?: string }> }) {
  await requireRole(MANAGEMENT);
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? '') ? sp.month! : currentMonth();
  const showDeleted = sp.deleted === '1';
  const { from, to } = monthBounds(month);
  const today = dhakaToday();
  const [vendors, products, sales, closing] = await Promise.all([listVendors(), listAdminProducts(), listWholesale(month, showDeleted), getMonthClosing(month)]);
  const live = sales.filter((s) => !s.deleted);
  const total = live.reduce((s, r) => s + r.total, 0), profit = live.reduce((s, r) => s + r.profit, 0);
  const qs = (deleted: boolean) => `/admin/wholesale?month=${month}${deleted ? '&deleted=1' : ''}`;

  return (
    <>
      <PageHeader icon="handshake" title="পাইকারি বিক্রি" subtitle="অন্য ব্যবসায়ী / দোকানের কাছে একসাথে বিক্রি। স্টক কমে, টাকা ক্যাশে ঢোকে, লাভ রিপোর্টে আসে।">
        <Link className="btn ghost" href="/admin/inventory">← স্টক</Link>
      </PageHeader>
      <MonthPicker month={month} />
      <ClosedMonthNote closed={closing.closed} />
      {!closing.closed && (vendors.length === 0 ? (
        <p className="card">আগে <Link href="/admin/vendors">সরবরাহকারী ও ক্রেতা</Link> পাতায় ক্রেতা (দোকান/ব্যবসায়ী) যোগ করুন।</p>
      ) : (
        <ActionForm action={recordWholesaleAction} className="card" resetOnSuccess>
          <h2>নতুন পাইকারি বিক্রি</h2>
          <div className="form-grid">
            <label>ক্রেতা (দোকান / ব্যবসায়ী)
              <select name="vendorId" required defaultValue="">
                <option value="" disabled>বেছে নিন…</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </label>
            <label>তারিখ<input name="date" type="date" required defaultValue={today >= from && today <= to ? today : from} min={from} max={to} /></label>
            <label className="wide">নোট<input name="note" maxLength={500} /></label>
          </div>
          <PurchaseItems mode="sale" products={products.filter((p) => p.stockQty > 0).map((p) => ({ id: p.id, name: p.name, avgCostPrice: p.avgCostPrice, stockQty: p.stockQty }))} />
          <p className="muted">নিশ্চিত হওয়া অনলাইন অর্ডারের জন্য বুক করা মাল এখানে বিক্রি করা যাবে না।</p>
          <SubmitButton>বিক্রি সংরক্ষণ করুন</SubmitButton>
        </ActionForm>
      ))}
      <div className="page-head">
        <h2 style={{ margin: 0 }}>{monthLabel(month)}: বিক্রি {tk(total)} · লাভ {tk(profit)}</h2>
        <ShowDeletedToggle showing={showDeleted} href={qs} />
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>#</th><th>তারিখ</th><th>ক্রেতা</th><th>পণ্য (পরিমাণ @ দাম)</th><th className="num">বিক্রি</th><th className="num">খরচ</th><th className="num">লাভ</th><th>লিখেছেন</th><th></th></tr></thead>
          <tbody>
            {sales.length === 0 && <tr><td colSpan={9} className="muted">এই মাসে কোনো পাইকারি বিক্রি নেই।</td></tr>}
            {sales.map((r) => (
              <tr key={r.id} className={r.deleted ? 'deleted' : undefined}>
                <td>#{r.id}</td><td>{r.date}</td><td>{r.buyer}</td><td className="wrap">{r.items}{r.note && <><br /><span className="muted">{r.note}</span></>}</td>
                <td className="num">{tk(r.total)}</td><td className="num">{tk(r.cost)}</td><td className={`num ${r.profit < 0 ? 'neg' : 'pos'}`}>{tk(r.profit)}</td><td>{r.createdBy}</td>
                <td>{r.deleted ? <DeletedNote reason={r.deleteReason} by={r.deletedBy} /> : !closing.closed && <SoftDeleteForm action={deleteWholesaleAction} id={r.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
