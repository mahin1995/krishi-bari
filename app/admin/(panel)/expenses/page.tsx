import { addExpenseAction, deleteExpenseAction, deleteExpenseCategoryAction, saveExpenseCategoryAction } from '@/app/admin/actions';
import { PageHeader } from '@/components/admin/PageHeader';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { ClosedMonthNote, MonthPicker } from '@/components/admin/MonthPicker';
import { DeletedNote, ShowDeletedToggle, SoftDeleteForm } from '@/components/admin/SoftDelete';
import { monthLabel, pct, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listExpenseCategories, listExpenses } from '@/lib/services/catalog-admin';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { getMonthClosing } from '@/lib/services/months';
import { dhakaToday } from '@/lib/services/reports';

export const metadata = { title: 'অন্যান্য খরচ' };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ month?: string; deleted?: string }> }) {
  await requireRole(MANAGEMENT);
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? '') ? sp.month! : currentMonth();
  const showDeleted = sp.deleted === '1';
  const { from, to } = monthBounds(month);
  const today = dhakaToday();
  const [categories, expenses, closing] = await Promise.all([listExpenseCategories(), listExpenses(from, to, showDeleted), getMonthClosing(month)]);
  const live = expenses.filter((e) => !e.deleted);
  const total = live.reduce((s, e) => s + e.amount, 0);
  const byCategory = [...live.reduce((m, e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount), new Map<string, number>())].sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader icon="expense" title="অন্যান্য খরচ" subtitle="ভাড়া, বেতন, বিজ্ঞাপন, কুরিয়ার: ব্যবসা চালানোর খরচ যা কোনো নির্দিষ্ট পণ্যের নয়।" />
      <p className="muted">ব্যবসা চালানোর খরচ যা কোনো নির্দিষ্ট পণ্যের নয়: ভাড়া, বেতন, বিজ্ঞাপন, কুরিয়ার ইত্যাদি। উৎপাদনের খরচ (স্পন, শ্রমিক…) &quot;নিজস্ব উৎপাদন&quot; পাতায় লিখুন।</p>
      <MonthPicker month={month} />
      <ClosedMonthNote closed={closing.closed} />
      <div className="grid-2">
        {!closing.closed && (
          <ActionForm action={addExpenseAction} className="card" resetOnSuccess>
            <h2>খরচ যোগ করুন</h2>
            {categories.length === 0 ? <p className="muted">আগে একটি খাত তৈরি করুন।</p> : (
              <div className="form-grid">
                <label>খাত
                  <select name="categoryId" required defaultValue="">
                    <option value="" disabled>বেছে নিন…</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label>টাকা (৳)<input name="amount" type="number" min={0.01} step="0.01" required /></label>
                <label>তারিখ<input name="date" type="date" required defaultValue={today >= from && today <= to ? today : from} min={from} max={to} /></label>
                <label>নোট<input name="note" maxLength={500} /></label>
              </div>
            )}
            <div className="form-actions"><SubmitButton>খরচ যোগ করুন</SubmitButton></div>
          </ActionForm>
        )}
        <section className="card">
          <h2>{monthLabel(month)}: খাত অনুযায়ী</h2>
          <table>
            <tbody>
              {byCategory.length === 0 && <tr><td className="muted">এই মাসে কোনো খরচ নেই।</td></tr>}
              {byCategory.map(([name, amount]) => (
                <tr key={name}><td>{name}</td><td className="num">{tk(amount)}</td><td className="num">{pct(total ? (amount / total) * 100 : null)}</td></tr>
              ))}
              <tr className="total"><td>মোট</td><td className="num">{tk(total)}</td><td></td></tr>
            </tbody>
          </table>
        </section>
      </div>

      <div className="page-head">
        <h2 style={{ margin: 0 }}>{monthLabel(month)}: সব খরচ</h2>
        <ShowDeletedToggle showing={showDeleted} href={(d) => `/admin/expenses?month=${month}${d ? '&deleted=1' : ''}`} />
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>তারিখ</th><th>খাত</th><th className="num">টাকা</th><th>নোট</th><th>লিখেছেন</th><th></th></tr></thead>
          <tbody>
            {expenses.length === 0 && <tr><td colSpan={6} className="muted">এই মাসে কোনো খরচ নেই।</td></tr>}
            {expenses.map((e) => (
              <tr key={e.id} className={e.deleted ? 'deleted' : undefined}>
                <td>{e.date}</td><td>{e.category}</td><td className="num">{tk(e.amount)}</td><td className="wrap">{e.note}</td><td>{e.createdBy}</td>
                <td>{e.deleted ? <DeletedNote reason={e.deleteReason} by={e.deletedBy} /> : !closing.closed && <SoftDeleteForm action={deleteExpenseAction} id={e.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="card">
        <h2>খরচের খাত</h2>
        <ActionForm action={saveExpenseCategoryAction} className="inline-form" resetOnSuccess>
          <input name="name" required maxLength={100} placeholder="যেমন: গুদাম ভাড়া" style={{ width: 220 }} aria-label="নতুন খাতের নাম" />
          <SubmitButton className="btn small">যোগ করুন</SubmitButton>
        </ActionForm>
        <ul className="cat-list">
          {categories.map((c) => (
            <li key={c.id}>
              <ActionForm action={saveExpenseCategoryAction} className="inline-form">
                <input type="hidden" name="id" value={c.id} />
                <input name="name" required maxLength={100} defaultValue={c.name} style={{ width: 200 }} aria-label="খাতের নাম" />
                <SubmitButton className="btn small">নাম বদলান</SubmitButton>
                <span className="cat-count">{c.used}টি খরচ</span>
              </ActionForm>
              {c.used === 0 && (
                <ActionForm action={deleteExpenseCategoryAction} className="inline-form" confirm={`${c.name} মুছে ফেলবেন?`}>
                  <input type="hidden" name="id" value={c.id} />
                  <SubmitButton className="btn small danger">মুছুন</SubmitButton>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
