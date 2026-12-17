import Link from 'next/link';
import { deleteDamageAction, recordDamageAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { ClosedMonthNote, MonthPicker } from '@/components/admin/MonthPicker';
import { PageHeader } from '@/components/admin/PageHeader';
import { DeletedNote, ShowDeletedToggle, SoftDeleteForm } from '@/components/admin/SoftDelete';
import { monthLabel, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { getMonthClosing } from '@/lib/services/months';
import { listAdminProducts } from '@/lib/services/products-admin';
import { dhakaToday } from '@/lib/services/reports';
import { listDamages } from '@/lib/services/stock-out';

export const metadata = { title: 'নষ্ট মাল' };

export default async function DamagesPage({ searchParams }: { searchParams: Promise<{ month?: string; deleted?: string }> }) {
  await requireRole(MANAGEMENT);
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? '') ? sp.month! : currentMonth();
  const showDeleted = sp.deleted === '1';
  const { from, to } = monthBounds(month);
  const today = dhakaToday();
  const [products, rows, closing] = await Promise.all([listAdminProducts(), listDamages(month, showDeleted), getMonthClosing(month)]);
  const totalLoss = rows.filter((r) => !r.deleted).reduce((s, r) => s + r.loss, 0);
  const qs = (deleted: boolean) => `/admin/damages?month=${month}${deleted ? '&deleted=1' : ''}`;

  return (
    <>
      <PageHeader icon="broken" title="নষ্ট মাল" subtitle="পচে যাওয়া, ভেঙে যাওয়া, মেয়াদ শেষ: যে মাল আর বিক্রি হবে না। স্টক থেকে বাদ যায়, খরচ ক্ষতি হিসেবে রিপোর্টে আসে।">
        <Link className="btn ghost" href="/admin/inventory">← স্টক</Link>
      </PageHeader>
      <MonthPicker month={month} />
      <ClosedMonthNote closed={closing.closed} />
      {!closing.closed && (
        <ActionForm action={recordDamageAction} className="card" resetOnSuccess>
          <h2>নষ্ট মাল লিখুন</h2>
          <div className="form-grid">
            <label>পণ্য
              <select name="productId" required defaultValue="">
                <option value="" disabled>বেছে নিন…</option>
                {products.map((p) => <option key={p.id} value={p.id} disabled={p.stockQty <= 0}>{p.name} (স্টক {p.stockQty}, গড় খরচ ৳{p.avgCostPrice})</option>)}
              </select>
            </label>
            <label>পরিমাণ<input name="qty" type="number" min={1} step={1} required /></label>
            <label>তারিখ<input name="date" type="date" required defaultValue={today >= from && today <= to ? today : from} min={from} max={to} /></label>
            <label>কী হয়েছে<input name="reason" required minLength={3} maxLength={300} placeholder="যেমন: ইঁদুরে কেটেছে, পচে গেছে" /></label>
          </div>
          <p className="muted">দাম দিতে হবে না: পণ্যের বর্তমান গড় ক্রয়মূল্য ধরে ক্ষতি হিসাব হবে।</p>
          <div className="form-actions"><SubmitButton className="btn danger">স্টক থেকে বাদ দিন</SubmitButton></div>
        </ActionForm>
      )}
      <div className="page-head">
        <h2 style={{ margin: 0 }}>{monthLabel(month)}: মোট ক্ষতি {tk(totalLoss)}</h2>
        <ShowDeletedToggle showing={showDeleted} href={qs} />
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>তারিখ</th><th>পণ্য</th><th className="num">পরিমাণ</th><th className="num">খরচ/ইউনিট</th><th className="num">ক্ষতি</th><th>কারণ</th><th>লিখেছেন</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="muted">এই মাসে কোনো নষ্ট মাল নেই।</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className={r.deleted ? 'deleted' : undefined}>
                <td>{r.date}</td><td>{r.product}</td><td className="num">{r.qty}</td><td className="num">{tk(r.unitCost)}</td><td className="num neg">{tk(r.loss)}</td>
                <td className="wrap">{r.reason}</td><td>{r.createdBy}</td>
                <td>{r.deleted ? <DeletedNote reason={r.deleteReason} by={r.deletedBy} /> : !closing.closed && <SoftDeleteForm action={deleteDamageAction} id={r.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
