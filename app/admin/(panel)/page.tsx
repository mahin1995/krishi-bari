import Link from 'next/link';
import { redirect } from 'next/navigation';
import { RevenueChart } from '@/components/admin/RevenueChart';
import { pct, tk } from '@/lib/admin/format';
import { requireAdmin } from '@/lib/auth/session';
import { dhakaToday, getDailySeries, getExpenseBreakdown, getInventory, getSummary, getTopProducts } from '@/lib/services/reports';

export const metadata = { title: 'ড্যাশবোর্ড' };

type Range = 'today' | 'month' | 'custom';
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

function resolveRange(sp: { range?: string; from?: string; to?: string }): { range: Range; from: string; to: string } {
  const today = dhakaToday();
  if (sp.range === 'today') return { range: 'today', from: today, to: today };
  if (sp.range === 'custom' && isDate(sp.from) && isDate(sp.to)) {
    let [from, to] = [sp.from!, sp.to!].sort();
    const maxSpan = 366 * 86400000;
    if (Date.parse(to) - Date.parse(from) > maxSpan) from = new Date(Date.parse(to) - maxSpan).toISOString().slice(0, 10);
    return { range: 'custom', from, to };
  }
  return { range: 'month', from: today.slice(0, 8) + '01', to: today };
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const admin = await requireAdmin();
  if (admin.role === 'STAFF') redirect('/admin/orders');
  const { range, from, to } = resolveRange(await searchParams);
  const [summary, top, series, expenses, inventory] = await Promise.all([
    getSummary(from, to), getTopProducts(from, to), getDailySeries(from, to), getExpenseBreakdown(from, to), getInventory(),
  ]);
  const lowStock = inventory.filter((p) => p.active && p.lowStock);

  return (
    <>
      <div className="page-head">
        <h1>ড্যাশবোর্ড</h1>
        {summary.pendingOrders > 0 && <Link className="btn primary" href="/admin/orders?status=PENDING">{summary.pendingOrders}টি অপেক্ষমাণ অর্ডার</Link>}
      </div>

      <form className="toolbar" method="get">
        <nav className="tabs" aria-label="সময়সীমা" style={{ margin: 0 }}>
          <Link href="/admin?range=today" aria-current={range === 'today' ? 'page' : undefined}>আজ</Link>
          <Link href="/admin?range=month" aria-current={range === 'month' ? 'page' : undefined}>এই মাস</Link>
        </nav>
        <input type="hidden" name="range" value="custom" />
        <label>থেকে <input type="date" name="from" defaultValue={from} required /></label>
        <label>পর্যন্ত <input type="date" name="to" defaultValue={to} required /></label>
        <button className={range === 'custom' ? 'btn primary' : 'btn'} type="submit">দেখুন</button>
        <span className="muted">{from} → {to} (ঢাকা সময়)। শুধু ডেলিভারি হওয়া অর্ডার বিক্রি হিসেবে ধরা হয়।</span>
      </form>

      <div className="kpis">
        <Kpi label="বিক্রি" value={summary.revenue} />
        <Kpi label="বিক্রিত পণ্যের খরচ" value={summary.cogs} />
        <Kpi label="মোট লাভ (গ্রস)" value={summary.grossProfit} />
        <Kpi label="উৎপাদন খরচ সমন্বয়" value={summary.productionAdjustment} />
        <Kpi label="অন্যান্য খরচ" value={summary.expenses} />
        <Kpi label="নিট লাভ" value={summary.netProfit} />
        <div className="kpi"><span>ডেলিভারি হওয়া অর্ডার</span><strong>{summary.orders}</strong></div>
      </div>
      <p className="muted">নিট লাভ = বিক্রি − বিক্রিত পণ্যের খরচ − উৎপাদন খরচ সমন্বয় − অন্যান্য খরচ। বিস্তারিত দেখতে <Link href="/admin/reports">মাসিক রিপোর্ট</Link>।</p>

      <section className="card">
        <h2>দৈনিক বিক্রি ও মোট লাভ</h2>
        <RevenueChart data={series} />
      </section>

      <div className="grid-2">
        <section>
          <h2>সবচেয়ে বেশি বিক্রি হওয়া পণ্য</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>পণ্য</th><th className="num">পরিমাণ</th><th className="num">বিক্রি</th><th className="num">লাভ</th><th className="num">মার্জিন</th></tr></thead>
              <tbody>
                {top.length === 0 && <tr><td colSpan={5} className="muted">এই সময়ে কোনো অর্ডার ডেলিভারি হয়নি।</td></tr>}
                {top.map((p) => (
                  <tr key={p.productId}>
                    <td>{p.name}</td><td className="num">{p.qty}</td><td className="num">{tk(p.revenue)}</td><td className="num">{tk(p.profit)}</td>
                    <td className="num">{pct(p.revenue > 0 ? (p.profit / p.revenue) * 100 : null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2>খাত অনুযায়ী অন্যান্য খরচ</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>খাত</th><th className="num">টাকা</th><th className="num">অংশ</th></tr></thead>
              <tbody>
                {expenses.length === 0 && <tr><td colSpan={3} className="muted">এই সময়ে কোনো খরচ নেই।</td></tr>}
                {expenses.map((e) => (
                  <tr key={e.name}><td>{e.name}</td><td className="num">{tk(e.amount)}</td><td className="num">{pct(summary.expenses ? (e.amount / summary.expenses) * 100 : null)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2>পণ্যের মার্জিন (বর্তমান দামে)</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>পণ্য</th><th className="num">গড় ক্রয়মূল্য</th><th className="num">বিক্রয়মূল্য</th><th className="num">প্রতি ইউনিটে লাভ</th><th className="num">মার্জিন</th></tr></thead>
              <tbody>
                {inventory.filter((p) => p.active).map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td className="num">{p.avgCostPrice > 0 ? tk(p.avgCostPrice) : <span className="muted" title="এখনো ক্রয় বা উৎপাদন এন্ট্রি নেই">খরচ নেই</span>}</td>
                    <td className="num">{tk(p.sellingPrice)}</td>
                    <td className="num">{p.avgCostPrice > 0 ? tk(p.profitPerUnit) : '—'}</td>
                    <td className="num">{p.avgCostPrice > 0 ? pct(p.marginPct) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2>স্টক কম</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>পণ্য</th><th className="num">স্টক</th><th className="num">সতর্কসীমা</th></tr></thead>
              <tbody>
                {lowStock.length === 0 && <tr><td colSpan={3} className="muted">সব পণ্যের স্টক সতর্কসীমার উপরে।</td></tr>}
                {lowStock.map((p) => (
                  <tr key={p.id} className="low"><td><Link href={`/admin/inventory/${p.id}`}>{p.name}</Link></td><td className="num">{p.stockQty}</td><td className="num">{p.lowStockThreshold}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

function Kpi({ label, value }: { label: string; value: number }) {
  return <div className={value < 0 ? 'kpi neg' : 'kpi'}><span>{label}</span><strong>{tk(value)}</strong></div>;
}
