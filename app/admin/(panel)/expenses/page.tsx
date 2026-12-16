import { addExpenseAction, deleteExpenseAction, deleteExpenseCategoryAction, saveExpenseCategoryAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { tk } from '@/lib/admin/format';
import { listExpenseCategories, listExpenses } from '@/lib/services/catalog-admin';
import { dhakaToday } from '@/lib/services/reports';

const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const today = dhakaToday();
  const from = isDate(sp.from) ? sp.from! : today.slice(0, 8) + '01';
  const to = isDate(sp.to) ? sp.to! : today;
  const [categories, expenses] = await Promise.all([listExpenseCategories(), listExpenses(from, to)]);
  const total = expenses.reduce((s, e) => s + e.amount, 0);

  return (
    <>
      <h1>Expenses</h1>
      <div className="grid-2">
        <ActionForm action={addExpenseAction} className="card" resetOnSuccess>
          <h2>Add expense</h2>
          {categories.length === 0 ? <p className="muted">Create an expense category first.</p> : (
            <div className="form-grid">
              <label>Category
                <select name="categoryId" required defaultValue="">
                  <option value="" disabled>Choose…</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label>Amount (৳)<input name="amount" type="number" min={0.01} step="0.01" required /></label>
              <label>Date<input name="date" type="date" required defaultValue={today} /></label>
              <label>Note<input name="note" maxLength={500} /></label>
            </div>
          )}
          <div className="form-actions"><SubmitButton>Add expense</SubmitButton></div>
        </ActionForm>

        <section className="card">
          <h2>Expense categories</h2>
          <ActionForm action={saveExpenseCategoryAction} className="inline-form" resetOnSuccess>
            <input name="name" required maxLength={100} placeholder="e.g. Rent, Ads, Packaging" style={{ width: 220 }} />
            <SubmitButton className="btn small">Add</SubmitButton>
          </ActionForm>
          <ul>
            {categories.map((c) => (
              <li key={c.id} style={{ marginTop: 8 }}>
                <ActionForm action={saveExpenseCategoryAction} className="inline-form">
                  <input type="hidden" name="id" value={c.id} />
                  <input name="name" required maxLength={100} defaultValue={c.name} style={{ width: 180 }} aria-label="Category name" />
                  <SubmitButton className="btn small">Rename</SubmitButton>
                  <span className="muted">{c.used} expense(s)</span>
                </ActionForm>
                {c.used === 0 && (
                  <ActionForm action={deleteExpenseCategoryAction} className="inline-form" confirm={`Delete ${c.name}?`}>
                    <input type="hidden" name="id" value={c.id} />
                    <SubmitButton className="btn small danger">Delete</SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <form className="toolbar" method="get">
        <label>From <input type="date" name="from" defaultValue={from} /></label>
        <label>To <input type="date" name="to" defaultValue={to} /></label>
        <button className="btn" type="submit">Filter</button>
        <span className="muted">Total: <strong>{tk(total)}</strong></span>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Category</th><th className="num">Amount</th><th>Note</th><th></th></tr></thead>
          <tbody>
            {expenses.length === 0 && <tr><td colSpan={5} className="muted">No expenses in this range.</td></tr>}
            {expenses.map((e) => (
              <tr key={e.id}>
                <td>{e.date}</td><td>{e.category}</td><td className="num">{tk(e.amount)}</td><td className="wrap">{e.note}</td>
                <td>
                  <ActionForm action={deleteExpenseAction} confirm="Delete this expense?">
                    <input type="hidden" name="id" value={e.id} />
                    <SubmitButton className="btn small danger">Delete</SubmitButton>
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
