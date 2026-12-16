import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { adjustStockAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { StockHelp } from '@/components/admin/StockHelp';
import { pct, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { getInventory } from '@/lib/services/reports';

export const metadata = { title: 'স্টক' };

export default async function InventoryPage() {
  await requireRole(MANAGEMENT);
  const items = await getInventory();
  const stockValue = items.reduce((s, i) => s + i.stockValue, 0);
  return (
    <>
      <PageHeader icon="stock" title="স্টক" subtitle="কোন পণ্য কত আছে, গড় ক্রয়মূল্য আর লাভ কত। নাম চাপলে স্টকের ইতিহাস দেখবেন।" />
      <StockHelp />
      <p className="muted">স্টকে থাকা মালের মোট মূল্য (গড় ক্রয়মূল্যে): <strong>{tk(stockValue)}</strong>। হলুদ সারি = স্টক কম।</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>পণ্য</th><th className="num">স্টক</th><th className="num">গড় ক্রয়মূল্য</th><th className="num">বিক্রয়মূল্য</th><th className="num">প্রতি ইউনিটে লাভ</th><th className="num">মার্জিন</th><th>স্টক সমন্বয় (+/−)</th></tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id} className={[p.lowStock && p.active ? 'low' : '', p.active ? '' : 'inactive'].join(' ').trim() || undefined}>
                <td><Link href={`/admin/inventory/${p.id}`}>{p.name}</Link>{p.lowStock && p.active && <> <span className="badge low">কম</span></>}{!p.active && ' (লুকানো)'}</td>
                <td className="num">{p.stockQty}</td>
                <td className="num">{p.avgCostPrice > 0 ? tk(p.avgCostPrice) : <span className="muted">খরচ নেই</span>}</td>
                <td className="num">{tk(p.sellingPrice)}</td>
                <td className="num">{p.avgCostPrice > 0 ? tk(p.profitPerUnit) : '—'}</td><td className="num">{p.avgCostPrice > 0 ? pct(p.marginPct) : '—'}</td>
                <td>
                  <ActionForm action={adjustStockAction} className="inline-form" resetOnSuccess>
                    <input type="hidden" name="id" value={p.id} />
                    <input name="delta" type="number" step={1} required placeholder="যেমন -2" aria-label={`${p.name} সমন্বয়`} />
                    <input name="unitCost" type="number" min={0} step="0.01" placeholder="দাম/ইউনিট" title="স্টক বাড়ালে: প্রতি ইউনিটের ক্রয়মূল্য (না দিলে বর্তমান গড়ই থাকবে)" aria-label="প্রতি ইউনিটের দাম" />
                    <input name="note" placeholder="কারণ" maxLength={200} style={{ width: 120 }} aria-label="কারণ" />
                    <SubmitButton className="btn small">প্রয়োগ</SubmitButton>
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
