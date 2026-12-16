import Link from 'next/link';
import { RevenueChart } from '@/components/admin/RevenueChart';
import { pct, tk } from '@/lib/admin/format';
import { dhakaToday, getDailySeries, getExpenseBreakdown, getInventory, getSummary, getTopProducts } from '@/lib/services/reports';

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
  const { range, from, to } = resolveRange(await searchParams);
  const [summary, top, series, expenses, inventory] = await Promise.all([
    getSummary(from, to), getTopProducts(from, to), getDailySeries(from, to), getExpenseBreakdown(from, to), getInventory(),
  ]);
  const lowStock = inventory.filter((p) => p.active && p.lowStock);

  return (
    <>
      <div className="page-head">
        <h1>Dashboard</h1>
        {summary.pendingOrders > 0 && <Link className="btn primary" href="/admin/orders?status=PENDING">{summary.pendingOrders} pending order(s)</Link>}
      </div>

      <form className="toolbar" method="get">
        <nav className="tabs" aria-label="Date range" style={{ margin: 0 }}>
          <Link href="/admin?range=today" aria-current={range === 'today' ? 'page' : undefined}>Today</Link>
          <Link href="/admin?range=month" aria-current={range === 'month' ? 'page' : undefined}>This month</Link>
        </nav>
        <input type="hidden" name="range" value="custom" />
        <label>From <input type="date" name="from" defaultValue={from} required /></label>
        <label>To <input type="date" name="to" defaultValue={to} required /></label>
        <button className={range === 'custom' ? 'btn primary' : 'btn'} type="submit">Apply</button>
        <span className="muted">{from} → {to} (Dhaka time). Revenue counts delivered orders only.</span>
      </form>

      <div className="kpis">
        <Kpi label="Revenue" value={summary.revenue} />
        <Kpi label="COGS" value={summary.cogs} />
        <Kpi label="Gross profit" value={summary.grossProfit} />
        <Kpi label="Expenses" value={summary.expenses} />
        <Kpi label="Net profit" value={summary.netProfit} />
        <div className="kpi"><span>Delivered orders</span><strong>{summary.orders}</strong></div>
      </div>

      <section className="card">
        <h2>Daily revenue vs gross profit</h2>
        <RevenueChart data={series} />
      </section>

      <div className="grid-2">
        <section>
          <h2>Top selling products</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Revenue</th><th className="num">Gross profit</th><th className="num">Margin</th></tr></thead>
              <tbody>
                {top.length === 0 && <tr><td colSpan={5} className="muted">No delivered orders in this range.</td></tr>}
                {top.map((p) => (
                  <tr key={p.productId}>
                    <td>{p.name}</td><td className="num">{p.qty}</td><td className="num">{tk(p.revenue)}</td><td className="num">{tk(p.profit)}</td>
                    <td className="num">{pct(p.revenue > 0 ? (p.profit / p.revenue) * 100 : null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2>Expenses by category</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Category</th><th className="num">Amount</th><th className="num">Share</th></tr></thead>
              <tbody>
                {expenses.length === 0 && <tr><td colSpan={3} className="muted">No expenses in this range.</td></tr>}
                {expenses.map((e) => (
                  <tr key={e.name}><td>{e.name}</td><td className="num">{tk(e.amount)}</td><td className="num">{pct(summary.expenses ? (e.amount / summary.expenses) * 100 : null)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2>Product margin (current prices)</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Product</th><th className="num">Cost</th><th className="num">Sell</th><th className="num">Profit/unit</th><th className="num">Margin</th></tr></thead>
              <tbody>
                {inventory.filter((p) => p.active).map((p) => (
                  <tr key={p.id}><td>{p.name}</td><td className="num">{tk(p.avgCostPrice)}</td><td className="num">{tk(p.sellingPrice)}</td><td className="num">{tk(p.profitPerUnit)}</td><td className="num">{pct(p.marginPct)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2>Low stock</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Product</th><th className="num">Stock</th><th className="num">Alert at</th></tr></thead>
              <tbody>
                {lowStock.length === 0 && <tr><td colSpan={3} className="muted">All products are above their alert level.</td></tr>}
                {lowStock.map((p) => (
                  <tr key={p.id} className="low"><td><Link href="/admin/inventory">{p.name}</Link></td><td className="num">{p.stockQty}</td><td className="num">{p.lowStockThreshold}</td></tr>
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
