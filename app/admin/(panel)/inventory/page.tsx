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
      <PageHeader icon="stock" title="স্টক" subtitle="কোন পণ্য কত আছে, কতটা অর্ডারে বুক করা, গড় ক্রয়মূল্য আর লাভ কত। নাম চাপলে স্টকের ইতিহাস দেখবেন।">
        <Link className="btn" href="/admin/damages">নষ্ট মাল লিখুন</Link>
        <Link className="btn" href="/admin/wholesale">পাইকারি বিক্রি</Link>
      </PageHeader>
      <StockHelp />
      <p className="muted">স্টকে থাকা মালের মোট মূল্য (গড় ক্রয়মূল্যে): <strong>{tk(stockValue)}</strong>। হলুদ সারি = স্টক কম।
        &quot;অর্ডারে বুকড&quot; = নিশ্চিত হওয়া অর্ডারের মাল, ডেলিভারি হলে স্টক থেকে বের হবে।</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>পণ্য</th><th className="num">স্টক</th><th className="num">অর্ডারে বুকড</th><th className="num">বিক্রিযোগ্য</th><th className="num">গড় ক্রয়মূল্য</th><th className="num">বিক্রয়মূল্য</th><th className="num">প্রতি ইউনিটে লাভ</th><th className="num">মার্জিন</th><th>গণনা ঠিক করুন (+/−)</th></tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id} className={[p.lowStock && p.active ? 'low' : '', p.active ? '' : 'inactive'].join(' ').trim() || undefined}>
                <td><Link href={`/admin/inventory/${p.id}`}>{p.name}</Link>{p.lowStock && p.active && <> <span className="badge low">কম</span></>}{!p.active && ' (লুকানো)'}</td>
                <td className="num">{p.stockQty}</td>
                <td className="num">{p.booked || <span className="muted">0</span>}</td>
                <td className="num"><strong className={p.available <= 0 ? 'neg' : undefined}>{p.available}</strong></td>
                <td className="num">{p.avgCostPrice > 0 ? tk(p.avgCostPrice) : <span className="muted">খরচ নেই</span>}</td>
                <td className="num">{tk(p.sellingPrice)}</td>
                <td className="num">{p.avgCostPrice > 0 ? tk(p.profitPerUnit) : '—'}</td><td className="num">{p.avgCostPrice > 0 ? pct(p.marginPct) : '—'}</td>
                <td>
                  <ActionForm action={adjustStockAction} className="inline-form" resetOnSuccess>
                    <input type="hidden" name="id" value={p.id} />
                    <input name="delta" type="number" step={1} required placeholder="যেমন -2" style={{ width: 90 }} aria-label={`${p.name}: কত বাড়বে/কমবে`} />
                    <input name="note" required minLength={2} placeholder="কারণ (যেমন গণনায় কম)" maxLength={200} style={{ width: 160 }} aria-label="কারণ" />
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
