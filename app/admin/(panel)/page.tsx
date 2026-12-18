import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AdminIcon, type AdminIconName } from '@/components/admin/AdminIcon';
import { PageHeader } from '@/components/admin/PageHeader';
import { RevenueChart } from '@/components/admin/RevenueChart';
import { monthLabel, pct, tk } from '@/lib/admin/format';
import { requireAdmin } from '@/lib/auth/session';
import { getCashBalance } from '@/lib/services/cash';
import { getTotalPayable } from '@/lib/services/payables';
import { currentMonth } from '@/lib/services/month-lock';
import { getMonthClosing } from '@/lib/services/months';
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
  const [summary, top, series, expenses, inventory, cash, payable] = await Promise.all([
    getSummary(from, to), getTopProducts(from, to), getDailySeries(from, to), getExpenseBreakdown(from, to), getInventory(), getCashBalance(), getTotalPayable(),
  ]);
  const lowStock = inventory.filter((p) => p.active && p.lowStock);
  const noCost = inventory.filter((p) => p.active && p.avgCostPrice === 0);
  const [y, m] = currentMonth().split('-').map(Number);
  const prevMonth = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const prevClosing = await getMonthClosing(prevMonth);
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Dhaka' }).format(new Date()));
  const greeting = hour < 12 ? 'শুভ সকাল' : hour < 17 ? 'শুভ দুপুর' : 'শুভ সন্ধ্যা';

  const attention: { icon: AdminIconName; text: string; href: string; tone: 'warn' | 'info' }[] = [];
  if (summary.pendingOrders) attention.push({ icon: 'orders', text: `${summary.pendingOrders}টি অর্ডার নিশ্চিত করার অপেক্ষায়`, href: '/admin/orders?status=PENDING', tone: 'warn' });
  if (lowStock.length) attention.push({ icon: 'stock', text: `${lowStock.length}টি পণ্যের স্টক কম: ${lowStock.slice(0, 3).map((p) => p.name).join(', ')}${lowStock.length > 3 ? '…' : ''}`, href: '/admin/inventory', tone: 'warn' });
  if (noCost.length) attention.push({ icon: 'purchase', text: `${noCost.length}টি পণ্যের ক্রয়মূল্য নেই, তাই লাভ ঠিক দেখাবে না। ক্রয় বা উৎপাদন এন্ট্রি দিন।`, href: '/admin/purchases', tone: 'info' });
  if (!prevClosing.closed) attention.push({ icon: 'lock', text: `${monthLabel(prevMonth)} এখনো বন্ধ করা হয়নি`, href: `/admin/reports?month=${prevMonth}#month-close`, tone: 'info' });

  return (
    <>
      <PageHeader icon="dashboard" title={`${greeting}, ${admin.name || 'অ্যাডমিন'}!`} subtitle="আজকের ব্যবসার এক নজরে হিসাব।" />

      <div className="quick-actions">
        <QuickAction href="/admin/orders?status=PENDING" icon="orders" label="অর্ডার দেখুন" badge={summary.pendingOrders} />
        <QuickAction href="/admin/purchases" icon="purchase" label="নতুন ক্রয়" />
        <QuickAction href="/admin/production" icon="production" label="উৎপাদন এন্ট্রি" />
        <QuickAction href="/admin/expenses" icon="expense" label="খরচ লিখুন" />
        <QuickAction href="/admin/cash" icon="money" label="ক্যাশ বই" />
        <QuickAction href="/admin/reports" icon="report" label="মাসিক রিপোর্ট" />
      </div>

      {attention.length > 0 && (
        <section className="attention">
          <h2><AdminIcon name="alert" /> যা দেখা দরকার</h2>
          <ul>
            {attention.map((a) => (
              <li key={a.href + a.text} className={a.tone}>
                <Link href={a.href}><AdminIcon name={a.icon} /><span>{a.text}</span><AdminIcon name="arrow" className="go" /></Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="toolbar range-bar">
        <nav className="tabs" aria-label="সময়সীমা" style={{ margin: 0 }}>
          <Link href="/admin?range=today" aria-current={range === 'today' ? 'page' : undefined}>আজ</Link>
          <Link href="/admin?range=month" aria-current={range === 'month' ? 'page' : undefined}>এই মাস</Link>
        </nav>
        <form className="toolbar" method="get" style={{ margin: 0 }}>
          <input type="hidden" name="range" value="custom" />
          <label>থেকে <input type="date" name="from" defaultValue={from} required /></label>
          <label>পর্যন্ত <input type="date" name="to" defaultValue={to} required /></label>
          <button className={range === 'custom' ? 'btn primary' : 'btn'} type="submit">দেখুন</button>
        </form>
      </div>

      <div className="kpis">
        <Kpi icon="money" label="নিট বিক্রি" value={summary.revenue}
          hint={[`${summary.orders}টি অর্ডার`, summary.wholesale ? `পাইকারি ৳${summary.wholesale}` : '', summary.discount ? `ছাড় ৳${summary.discount}` : '', summary.refunds ? `রিফান্ড ৳${summary.refunds}` : ''].filter(Boolean).join(' · ')} />
        <Kpi icon="stock" label="বিক্রিত পণ্যের খরচ" value={summary.cogs} />
        <Kpi icon="trendUp" label="মোট লাভ (গ্রস)" value={summary.grossProfit} hint={summary.revenue ? `মার্জিন ${pct((summary.grossProfit / summary.revenue) * 100)}` : undefined} />
        <Kpi icon="production" label="উৎপাদন খরচ সমন্বয়" value={summary.productionAdjustment} />
        <Kpi icon="broken" label="নষ্ট মাল" value={summary.damage} />
        <Kpi icon="expense" label="অন্যান্য খরচ" value={summary.expenses} />
        <Kpi icon="report" label="নিট লাভ" value={summary.netProfit} highlight />
        <Link href="/admin/cash" className="kpi-link"><Kpi icon="money" label="ক্যাশ: এখন হাতে" value={cash} hint="সব সময়ের হিসাব · ক্যাশ বই দেখুন" /></Link>
        <Link href="/admin/payables" className="kpi-link"><Kpi icon="vendor" label="সরবরাহকারীর বাকি" value={payable} hint={payable > 0 ? 'আমাদের দিতে হবে · বিস্তারিত দেখুন' : 'কোনো বাকি নেই'} /></Link>
      </div>
      <p className="muted small">নিট বিক্রি = ডেলিভারি হওয়া অর্ডার − কুপন ছাড় + পাইকারি বিক্রি − রিফান্ড। নিট লাভ = নিট বিক্রি − বিক্রিত পণ্যের খরচ − উৎপাদন খরচ সমন্বয় − নষ্ট মাল − অন্যান্য খরচ ({from} → {to})।</p>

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

function Kpi({ icon, label, value, hint, highlight = false }: { icon: AdminIconName; label: string; value: number; hint?: string; highlight?: boolean }) {
  const cls = ['kpi', value < 0 ? 'neg' : '', highlight ? (value < 0 ? 'highlight bad' : 'highlight good') : ''].filter(Boolean).join(' ');
  return (
    <div className={cls}>
      <span className="kpi-icon"><AdminIcon name={icon} /></span>
      <span className="kpi-label">{label}</span>
      <strong>{tk(value)}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function QuickAction({ href, icon, label, badge = 0 }: { href: string; icon: AdminIconName; label: string; badge?: number }) {
  return (
    <Link className="quick-action" href={href}>
      <span className="qa-icon"><AdminIcon name={icon} size={22} /></span>
      <span>{label}</span>
      {badge > 0 && <span className="nav-count">{badge}</span>}
    </Link>
  );
}
