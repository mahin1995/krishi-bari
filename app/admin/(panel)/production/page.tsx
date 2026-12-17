import { PageHeader } from '@/components/admin/PageHeader';
import {
  addProductionCostAction, addProductionEntryAction, deleteProductionCostAction, deleteProductionCostCategoryAction,
  deleteProductionEntryAction, saveProductionCostCategoryAction,
} from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { ClosedMonthNote, MonthPicker } from '@/components/admin/MonthPicker';
import { ProductionEntryFields } from '@/components/admin/ProductionEntryFields';
import { DeletedNote, ShowDeletedToggle, SoftDeleteForm } from '@/components/admin/SoftDelete';
import { monthLabel, pct, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { getMonthClosing } from '@/lib/services/months';
import {
  getProductionCosting, listProductionCostCategories, listProductionCosts, listProductionEntries, suggestedUnitCosts,
} from '@/lib/services/production';
import { listAdminProducts } from '@/lib/services/products-admin';
import { dhakaToday } from '@/lib/services/reports';

export const metadata = { title: 'নিজস্ব উৎপাদন' };

export default async function ProductionPage({ searchParams }: { searchParams: Promise<{ month?: string; deleted?: string }> }) {
  await requireRole(MANAGEMENT);
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? '') ? sp.month! : currentMonth();
  const showDeleted = sp.deleted === '1';
  const { from, to } = monthBounds(month);
  const today = dhakaToday();
  const defaultDate = today >= from && today <= to ? today : from;

  const [closing, costing, entries, costs, categories, products, suggested] = await Promise.all([
    getMonthClosing(month), getProductionCosting(month), listProductionEntries(month, showDeleted), listProductionCosts(month, showDeleted),
    listProductionCostCategories(), listAdminProducts(), suggestedUnitCosts(),
  ]);
  const totalActual = costing.products.reduce((s, p) => s + p.actualCost, 0) + costing.unallocatedShared;
  const totalEstimated = costing.products.reduce((s, p) => s + p.estimatedCost, 0);
  const href = (deleted: boolean) => `/admin/production?month=${month}${deleted ? '&deleted=1' : ''}`;

  return (
    <>
      <PageHeader icon="production" title="নিজস্ব উৎপাদন" subtitle="নিজে যা চাষ বা তৈরি করেন, তার পরিমাণ আর মাসের খরচ লিখুন।" />
      <details className="help">
        <summary>নিজস্ব উৎপাদনের হিসাব কীভাবে হয়? (মাসিক হিসাব)</summary>
        <ul>
          <li><strong>উৎপাদন এন্ট্রি:</strong> যেদিন মাল তৈরি হলো (যেমন ২০ প্যাক মাশরুম), সেদিন পরিমাণ লিখুন। সাথে সাথে স্টক বাড়বে।</li>
          <li>তখনো মাসের পুরো খরচ জানা থাকে না, তাই <strong>আনুমানিক খরচ/ইউনিট</strong> ধরা হয় (আগের বন্ধ মাসের আসল খরচ, না থাকলে বর্তমান গড়)।</li>
          <li><strong>উৎপাদন খরচ:</strong> মাসজুড়ে যা খরচ হয় (স্পন, শ্রমিক, বিদ্যুৎ…) খাত অনুযায়ী লিখুন। নির্দিষ্ট পণ্যের না হলে &quot;সব পণ্যে ভাগ&quot; বেছে নিন; উৎপাদিত পরিমাণ অনুযায়ী ভাগ হবে।</li>
          <li><strong>আসল খরচ/ইউনিট</strong> = মাসের মোট উৎপাদন খরচ ÷ মাসে উৎপাদিত পরিমাণ।</li>
          <li>আসল আর আনুমানিকের পার্থক্য (<strong>উৎপাদন খরচ সমন্বয়</strong>) ওই মাসের লাভ-ক্ষতিতে যোগ হয়, ফলে মাস শেষে পুরো খরচই হিসাবে আসে।</li>
          <li>মাস বন্ধ করলে আসল খরচ/ইউনিট স্থির হয়, আর পরের মাসের আনুমানিক খরচ হিসেবে সেটাই আসে।</li>
        </ul>
      </details>
      <MonthPicker month={month} />
      <ClosedMonthNote closed={closing.closed} />

      <h2>{monthLabel(month)}: প্রতি ইউনিট খরচ</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>পণ্য</th><th className="num">উৎপাদন</th><th className="num">আসল খরচ</th><th className="num">আসল / ইউনিট</th><th className="num">আনুমানিক / ইউনিট</th><th className="num">বিক্রয়মূল্য</th><th className="num">মার্জিন (আসল খরচে)</th><th>কোন খাতে খরচ বেশি (প্রতি ইউনিট)</th></tr>
          </thead>
          <tbody>
            {costing.products.length === 0 && <tr><td colSpan={8} className="muted">এই মাসে এখনো উৎপাদন বা উৎপাদন খরচ নেই।</td></tr>}
            {costing.products.map((p) => (
              <tr key={p.productId}>
                <td>{p.name}</td><td className="num">{p.producedQty}</td><td className="num">{tk(p.actualCost)}</td>
                <td className="num">{p.actualUnitCost === null ? '—' : tk(p.actualUnitCost)}</td>
                <td className="num">{p.estimatedUnitCost === null ? '—' : tk(p.estimatedUnitCost)}</td>
                <td className="num">{tk(p.sellingPrice)}</td>
                <td className="num">{p.actualUnitCost === null || p.sellingPrice === 0 ? '—' : pct(((p.sellingPrice - p.actualUnitCost) / p.sellingPrice) * 100)}</td>
                <td className="wrap">{p.perUnitByCategory.map((c, i) => <span key={c.category}>{i ? ' · ' : ''}{i === 0 ? <strong>{c.category} {tk(c.perUnit)}</strong> : `${c.category} ${tk(c.perUnit)}`}</span>)}</td>
              </tr>
            ))}
            <tr className="total">
              <td>মোট</td><td></td><td className="num">{tk(totalActual)}</td>
              <td colSpan={5}>স্টকে আনুমানিক ধরা হয়েছে {tk(totalEstimated)} · সমন্বয় {tk(totalActual - totalEstimated)}{costing.unallocatedShared > 0 && ` (ভাগ করা যায়নি ${tk(costing.unallocatedShared)}: এ মাসে উৎপাদন নেই)`}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {!closing.closed && (
        <div className="grid-2">
          <ActionForm action={addProductionEntryAction} className="card" resetOnSuccess>
            <h2>উৎপাদন এন্ট্রি (স্টক বাড়বে)</h2>
            <div className="form-grid">
              <ProductionEntryFields products={products.map((p) => ({ id: p.id, name: p.name, suggested: suggested.get(p.id) ?? 0 }))} />
              <label>তারিখ<input name="date" type="date" required defaultValue={defaultDate} min={from} max={to} /></label>
              <label className="wide">নোট<input name="note" maxLength={500} placeholder="যেমন: ২ নম্বর ঘর থেকে" /></label>
            </div>
            <div className="form-actions"><SubmitButton>উৎপাদন যোগ করুন</SubmitButton></div>
          </ActionForm>

          <ActionForm action={addProductionCostAction} className="card" resetOnSuccess>
            <h2>উৎপাদন খরচ লিখুন</h2>
            <div className="form-grid">
              <label>খাত
                <select name="categoryId" required defaultValue="">
                  <option value="" disabled>বেছে নিন…</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
              <label>কোন পণ্যের খরচ
                <select name="productId" defaultValue="">
                  <option value="">সব পণ্যে ভাগ (যেমন বিদ্যুৎ)</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label>টাকা (৳)<input name="amount" type="number" min={0.01} step="0.01" required /></label>
              <label>তারিখ<input name="date" type="date" required defaultValue={defaultDate} min={from} max={to} /></label>
              <label className="wide">নোট<input name="note" maxLength={500} /></label>
            </div>
            <div className="form-actions"><SubmitButton>খরচ যোগ করুন</SubmitButton></div>
          </ActionForm>
        </div>
      )}

      <div className="page-head">
        <h2 style={{ margin: 0 }}>{monthLabel(month)}: উৎপাদন এন্ট্রি</h2>
        <ShowDeletedToggle showing={showDeleted} href={href} />
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>তারিখ</th><th>পণ্য</th><th className="num">পরিমাণ</th><th className="num">আনুমানিক / ইউনিট</th><th>নোট</th><th>লিখেছেন</th><th></th></tr></thead>
          <tbody>
            {entries.length === 0 && <tr><td colSpan={7} className="muted">কোনো এন্ট্রি নেই।</td></tr>}
            {entries.map((e) => (
              <tr key={e.id} className={e.deleted ? 'deleted' : undefined}>
                <td>{e.date}</td><td>{e.product}</td><td className="num">{e.qty}</td><td className="num">{tk(e.unitCost)}</td><td className="wrap">{e.note}</td><td>{e.createdBy}</td>
                <td>{e.deleted ? <DeletedNote reason={e.deleteReason} by={e.deletedBy} /> : !closing.closed && <SoftDeleteForm action={deleteProductionEntryAction} id={e.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>{monthLabel(month)}: উৎপাদন খরচ</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>তারিখ</th><th>খাত</th><th>পণ্য</th><th className="num">টাকা</th><th>নোট</th><th>লিখেছেন</th><th></th></tr></thead>
          <tbody>
            {costs.length === 0 && <tr><td colSpan={7} className="muted">কোনো খরচ নেই।</td></tr>}
            {costs.map((c) => (
              <tr key={c.id} className={c.deleted ? 'deleted' : undefined}>
                <td>{c.date}</td><td>{c.category}</td><td>{c.product ?? 'সব পণ্যে ভাগ'}</td><td className="num">{tk(c.amount)}</td><td className="wrap">{c.note}</td><td>{c.createdBy}</td>
                <td>{c.deleted ? <DeletedNote reason={c.deleteReason} by={c.deletedBy} /> : !closing.closed && <SoftDeleteForm action={deleteProductionCostAction} id={c.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="card">
        <h2>উৎপাদন খরচের খাত</h2>
        <ActionForm action={saveProductionCostCategoryAction} className="inline-form" resetOnSuccess>
          <input name="name" required maxLength={100} placeholder="যেমন: খড় / ভুসি" style={{ width: 220 }} aria-label="নতুন খাতের নাম" />
          <SubmitButton className="btn small">যোগ করুন</SubmitButton>
        </ActionForm>
        <ul className="cat-list">
          {categories.map((c) => (
            <li key={c.id}>
              <ActionForm action={saveProductionCostCategoryAction} className="inline-form">
                <input type="hidden" name="id" value={c.id} />
                <input name="name" required maxLength={100} defaultValue={c.name} style={{ width: 200 }} aria-label="খাতের নাম" />
                <SubmitButton className="btn small">নাম বদলান</SubmitButton>
                <span className="cat-count">{c.used}টি খরচ</span>
              </ActionForm>
              {c.used === 0 && (
                <ActionForm action={deleteProductionCostCategoryAction} className="inline-form" confirm={`${c.name} মুছে ফেলবেন?`}>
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
