import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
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
      <PageHeader icon="stock" title="স্টক (সব মাল)" subtitle="কোন পণ্য কত আছে। কোনো পণ্যে চাপলে সেখান থেকেই মাল কেনা, নিজে তৈরি, পাইকারি বিক্রি বা নষ্ট মাল লিখতে পারবেন।" />
      <StockHelp />
      <p className="muted">স্টকে থাকা মালের মোট মূল্য (গড় ক্রয়মূল্যে): <strong>{tk(stockValue)}</strong>। হলুদ সারি = স্টক কম।
        &quot;অর্ডারে বুকড&quot; = নিশ্চিত হওয়া অর্ডারের মাল, ডেলিভারি হলে স্টক থেকে বের হবে।</p>
      <div className="table-wrap">
        <table className="row-links">
          <thead>
            <tr><th>পণ্য</th><th className="num">স্টক</th><th className="num">অর্ডারে বুকড</th><th className="num">বিক্রিযোগ্য</th><th className="num">গড় ক্রয়মূল্য</th><th className="num">বিক্রয়মূল্য</th><th className="num">প্রতি ইউনিটে লাভ</th><th className="num">মার্জিন</th><th></th></tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id} className={[p.lowStock && p.active ? 'low' : '', p.active ? '' : 'inactive'].join(' ').trim() || undefined}>
                <td><Link href={`/admin/inventory/${p.id}`}><strong>{p.name}</strong></Link>{p.lowStock && p.active && <> <span className="badge low">কম</span></>}{!p.active && ' (লুকানো)'}</td>
                <td className="num">{p.stockQty}</td>
                <td className="num">{p.booked || <span className="muted">0</span>}</td>
                <td className="num"><strong className={p.available <= 0 ? 'neg' : undefined}>{p.available}</strong></td>
                <td className="num">{p.avgCostPrice > 0 ? tk(p.avgCostPrice) : <span className="muted">খরচ নেই</span>}</td>
                <td className="num">{tk(p.sellingPrice)}</td>
                <td className="num">{p.avgCostPrice > 0 ? tk(p.profitPerUnit) : '—'}</td><td className="num">{p.avgCostPrice > 0 ? pct(p.marginPct) : '—'}</td>
                <td><Link className="btn small" href={`/admin/inventory/${p.id}`}>কেনা / বিক্রি / নষ্ট →</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
