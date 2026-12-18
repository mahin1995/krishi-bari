import Link from 'next/link';
import { notFound } from 'next/navigation';
import { deleteVendorPaymentAction, recordVendorPaymentAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { AdminIcon } from '@/components/admin/AdminIcon';
import { PageHeader } from '@/components/admin/PageHeader';
import { DeletedNote, SoftDeleteForm } from '@/components/admin/SoftDelete';
import { tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { getVendorLedger, listVendorPurchases, PAYMENT_METHOD_LABELS, PAYMENT_METHODS } from '@/lib/services/payables';
import { dhakaToday } from '@/lib/services/reports';

export const metadata = { title: 'সরবরাহকারীর খাতা' };

export default async function VendorLedgerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(MANAGEMENT);
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [ledger, purchases] = await Promise.all([getVendorLedger(id), listVendorPurchases(id)]);
  if (!ledger) notFound();
  const { vendor, entries, purchased, paid, due } = ledger;

  return (
    <>
      <PageHeader icon="vendor" title={<>{vendor.name} <span className="muted small">· খাতা</span></>}
        subtitle={<>{vendor.phone && <a href={`tel:${vendor.phone}`}>{vendor.phone}</a>}{vendor.phone && vendor.address && ' · '}{vendor.address}</>}>
        <Link className="btn ghost" href="/admin/payables">← সব বাকি</Link>
      </PageHeader>

      <div className="kpis">
        <div className="kpi"><span className="kpi-icon"><AdminIcon name="purchase" /></span>
          <span className="kpi-label">মোট কেনা</span><strong>{tk(vendor.opening + purchased)}</strong>
          <small>{vendor.opening > 0 ? `আগের বাকি ${tk(vendor.opening)} সহ` : 'সব ক্রয় মিলিয়ে'}</small></div>
        <div className="kpi"><span className="kpi-icon"><AdminIcon name="money" /></span>
          <span className="kpi-label">মোট দেওয়া</span><strong>{tk(paid)}</strong><small>কেনার সময় + পরে দেওয়া</small></div>
        <div className={`kpi highlight ${due > 0 ? 'bad' : 'good'}`}><span className="kpi-icon"><AdminIcon name="vendor" /></span>
          <span className="kpi-label">{due < 0 ? 'অগ্রিম দেওয়া আছে' : 'এখন বাকি'}</span><strong>{tk(Math.abs(due))}</strong>
          <small>{due > 0 ? 'এই সরবরাহকারীকে দিতে হবে' : due < 0 ? 'পরের কেনা থেকে কাটা যাবে' : 'কোনো বাকি নেই'}</small></div>
      </div>

      <ActionForm action={recordVendorPaymentAction} className="card next-step" resetOnSuccess>
        <h2 id="pay">পরিশোধ লিখুন</h2>
        <p className="muted">এই সরবরাহকারীকে টাকা দিলে এখানে লিখুন। বাকি কমবে আর টাকাটা ক্যাশ বই থেকে বাদ যাবে (ব্যাংক বা বিকাশে দিলেও)।</p>
        <input type="hidden" name="vendorId" value={vendor.id} />
        <div className="form-grid">
          <label>টাকা (৳)<input name="amount" type="number" min={0.01} step="0.01" required defaultValue={due > 0 ? due : undefined} placeholder="0" /></label>
          <label>তারিখ<input name="date" type="date" required defaultValue={dhakaToday()} /></label>
          <label>কীভাবে দিলেন
            <select name="method" defaultValue="CASH">
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
            </select>
          </label>
          <label>কোন ক্রয়ের জন্য (ইচ্ছা হলে)
            <select name="purchaseId" defaultValue="">
              <option value="">নির্দিষ্ট না, মোট বাকি থেকে</option>
              {purchases.map((p) => <option key={p.id} value={p.id}>ক্রয় #{p.id} · {p.date} · {tk(p.total)}</option>)}
            </select>
          </label>
          <label className="wide">নোট<input name="note" maxLength={500} placeholder="যেমন: রহিম ভাইয়ের হাতে দিলাম" /></label>
        </div>
        <div className="form-actions"><SubmitButton>পরিশোধ সংরক্ষণ করুন</SubmitButton></div>
      </ActionForm>

      <h2>খাতা</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>তারিখ</th><th>বিবরণ</th><th className="num">কেনা / বাকি (+)</th><th className="num">দেওয়া (−)</th><th className="num">বাকি</th><th>লিখেছেন</th><th></th></tr></thead>
          <tbody>
            {entries.length === 0 && <tr><td colSpan={7} className="muted">এখনো কোনো লেনদেন নেই।</td></tr>}
            {entries.map((e, i) => (
              <tr key={`${e.kind}-${e.refId}-${i}`} className={e.deleted ? 'deleted' : undefined}>
                <td>{e.date ?? '—'}</td>
                <td className="wrap">
                  {e.kind === 'PURCHASE' ? <Link href="/admin/purchases">{e.label}</Link> : e.label}
                  {e.method && !e.deleted && <span className="badge" style={{ marginLeft: 6 }}>{PAYMENT_METHOD_LABELS[e.method]}</span>}
                  {e.note && <div className="muted small">{e.note}</div>}
                </td>
                <td className="num">{e.owed > 0 ? tk(e.owed) : ''}</td>
                <td className="num">{e.paid > 0 ? tk(e.paid) : ''}</td>
                <td className="num"><strong className={e.balance > 0 ? 'neg' : undefined}>{e.balance < 0 ? `অগ্রিম ${tk(-e.balance)}` : tk(e.balance)}</strong></td>
                <td>{e.createdBy}</td>
                <td>{e.kind === 'PAYMENT' && (e.deleted ? <DeletedNote reason={e.deleteReason ?? null} by={e.deletedBy ?? ''} /> : <SoftDeleteForm action={deleteVendorPaymentAction} id={e.refId!} />)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">ভুল ক্রয় মুছতে <Link href="/admin/purchases">মাল কেনা</Link> পাতায় যান। আগের বাকি বদলাতে <Link href="/admin/vendors">সরবরাহকারী ও ক্রেতা</Link> পাতায় যান।</p>
    </>
  );
}
