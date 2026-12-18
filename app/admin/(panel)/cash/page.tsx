import Link from 'next/link';
import { addCashEntryAction, deleteCashEntryAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { ClosedMonthNote, MonthPicker } from '@/components/admin/MonthPicker';
import { PageHeader } from '@/components/admin/PageHeader';
import { DeletedNote, ShowDeletedToggle, SoftDeleteForm } from '@/components/admin/SoftDelete';
import { monthLabel, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { getCashBook, listCashEntries, type CashKind } from '@/lib/services/cash';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { getMonthClosing } from '@/lib/services/months';
import { dhakaToday } from '@/lib/services/reports';

export const metadata = { title: 'ক্যাশ বই' };

const KIND: Record<CashKind, string> = {
  ORDER: 'অনলাইন অর্ডার', WHOLESALE: 'পাইকারি বিক্রি', REFUND: 'রিফান্ড', PURCHASE: 'মাল ক্রয়', VENDOR_PAYMENT: 'সরবরাহকারীকে পরিশোধ',
  EXPENSE: 'অন্যান্য খরচ', PRODUCTION: 'উৎপাদন খরচ', MANUAL: 'হাতে লেখা',
};
const linkFor = (kind: CashKind, refId: number) =>
  kind === 'ORDER' || kind === 'REFUND' ? `/admin/orders/${refId}` : kind === 'PURCHASE' ? '/admin/purchases' : kind === 'VENDOR_PAYMENT' ? `/admin/payables/${refId}` : kind === 'WHOLESALE' ? '/admin/wholesale'
    : kind === 'EXPENSE' ? '/admin/expenses' : kind === 'PRODUCTION' ? '/admin/production' : null;

export default async function CashPage({ searchParams }: { searchParams: Promise<{ month?: string; deleted?: string }> }) {
  await requireRole(MANAGEMENT);
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? '') ? sp.month! : currentMonth();
  const showDeleted = sp.deleted === '1';
  const { from, to } = monthBounds(month);
  const today = dhakaToday();
  const [book, manual, closing] = await Promise.all([getCashBook(month), listCashEntries(month, showDeleted), getMonthClosing(month)]);
  const qs = (deleted: boolean) => `/admin/cash?month=${month}${deleted ? '&deleted=1' : ''}`;

  return (
    <>
      <PageHeader icon="money" title="ক্যাশ বই" subtitle="কত টাকা এলো, কত গেল, হাতে কত আছে। অর্ডার, বিক্রি, রিফান্ড, ক্রয় আর খরচ নিজে থেকেই এখানে আসে।" />
      <details className="help">
        <summary>ক্যাশ বই কীভাবে হিসাব হয়?</summary>
        <ul>
          <li><strong>টাকা আসে:</strong> অর্ডার &quot;ডেলিভারি হয়েছে&quot; হলে ক্রেতা যা দিয়েছেন (ডেলিভারি চার্জসহ), আর পাইকারি বিক্রি।</li>
          <li><strong>টাকা যায়:</strong> রিফান্ড, মাল ক্রয়, অন্যান্য খরচ আর উৎপাদন খরচ, যে তারিখে লেখা হয়েছে সেদিন।</li>
          <li>এর বাইরের টাকা (শুরুর ব্যালেন্স, মালিকের জমা বা তুলে নেওয়া, ব্যাংকে রাখা) নিচের ফর্মে হাতে লিখুন।</li>
          <li>এখানে সব লেনদেন নগদ ধরা হয়েছে। ভুল এন্ট্রি মুছলে ক্যাশ থেকেও বাদ যায়।</li>
        </ul>
      </details>
      <MonthPicker month={month} />
      <ClosedMonthNote closed={closing.closed} />
      <div className="kpis">
        <div className="kpi"><span className="kpi-label">মাসের শুরুতে</span><strong>{tk(book.openingBalance)}</strong></div>
        <div className="kpi in"><span className="kpi-label">এসেছে</span><strong>+ {tk(book.cashIn)}</strong></div>
        <div className="kpi out"><span className="kpi-label">গেছে</span><strong>− {tk(book.cashOut)}</strong></div>
        <div className={`kpi highlight ${book.closingBalance < 0 ? 'neg' : 'good'}`}><span className="kpi-label">{month === currentMonth() ? 'এখন হাতে' : 'মাসের শেষে'}</span><strong>{tk(book.closingBalance)}</strong></div>
      </div>
      {book.closingBalance < 0 && <p className="form-msg error">ব্যালেন্স মাইনাস দেখাচ্ছে: সম্ভবত শুরুর ব্যালেন্স বা মালিকের জমা লেখা হয়নি। নিচে &quot;টাকা এসেছে&quot; হিসেবে লিখুন।</p>}

      <div className="grid-2">
        {!closing.closed && (
          <ActionForm action={addCashEntryAction} className="card" resetOnSuccess>
            <h2>হাতে লিখুন</h2>
            <div className="form-grid">
              <label>ধরন
                <select name="direction" required defaultValue="IN">
                  <option value="IN">টাকা এসেছে (জমা)</option>
                  <option value="OUT">টাকা গেছে (উত্তোলন / অন্য)</option>
                </select>
              </label>
              <label>টাকা (৳)<input name="amount" type="number" min={0.01} step="0.01" required /></label>
              <label>তারিখ<input name="date" type="date" required defaultValue={today >= from && today <= to ? today : from} min={from} max={to} /></label>
              <label>বিবরণ<input name="note" required minLength={2} maxLength={300} placeholder="যেমন: শুরুর ব্যালেন্স, মালিকের জমা" /></label>
            </div>
            <div className="form-actions"><SubmitButton>সংরক্ষণ করুন</SubmitButton></div>
          </ActionForm>
        )}
        <section className="card">
          <h2>{monthLabel(month)}: কোথা থেকে কত</h2>
          <table>
            <tbody>
              {book.byKind.length === 0 && <tr><td className="muted">এই মাসে কোনো লেনদেন নেই।</td></tr>}
              {book.byKind.map((k) => (
                <tr key={k.kind}><td>{KIND[k.kind]}</td><td className={`num ${k.amount < 0 ? 'neg' : 'pos'}`}>{k.amount < 0 ? '− ' : '+ '}{tk(Math.abs(k.amount))}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <h2>{monthLabel(month)}: সব লেনদেন</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>তারিখ</th><th>ধরন</th><th>বিবরণ</th><th className="num">এসেছে</th><th className="num">গেছে</th><th className="num">ব্যালেন্স</th></tr></thead>
          <tbody>
            <tr><td colSpan={5}><span className="muted">মাসের শুরুর ব্যালেন্স</span></td><td className="num">{tk(book.openingBalance)}</td></tr>
            {book.entries.map((e, i) => {
              const href = linkFor(e.kind, e.refId);
              return (
                <tr key={i}>
                  <td>{e.date}</td><td><span className="badge">{KIND[e.kind]}</span></td>
                  <td className="wrap">{href ? <Link href={href}>{e.label}</Link> : e.label}</td>
                  <td className="num pos">{e.amount > 0 ? tk(e.amount) : ''}</td><td className="num neg">{e.amount < 0 ? tk(-e.amount) : ''}</td>
                  <td className="num">{tk(e.balance)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="page-head">
        <h2 style={{ margin: 0 }}>হাতে লেখা এন্ট্রি</h2>
        <ShowDeletedToggle showing={showDeleted} href={qs} />
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>তারিখ</th><th>ধরন</th><th className="num">টাকা</th><th>বিবরণ</th><th>লিখেছেন</th><th></th></tr></thead>
          <tbody>
            {manual.length === 0 && <tr><td colSpan={6} className="muted">এই মাসে হাতে লেখা কোনো এন্ট্রি নেই।</td></tr>}
            {manual.map((m) => (
              <tr key={m.id} className={m.deleted ? 'deleted' : undefined}>
                <td>{m.date}</td><td>{m.direction === 'IN' ? 'এসেছে' : 'গেছে'}</td><td className={`num ${m.direction === 'IN' ? 'pos' : 'neg'}`}>{tk(m.amount)}</td>
                <td className="wrap">{m.note}</td><td>{m.createdBy}</td>
                <td>{m.deleted ? <DeletedNote reason={m.deleteReason} by={m.deletedBy} /> : !closing.closed && <SoftDeleteForm action={deleteCashEntryAction} id={m.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
