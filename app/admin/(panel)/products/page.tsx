import Link from 'next/link';
import { AdminIcon } from '@/components/admin/AdminIcon';
import { PageHeader } from '@/components/admin/PageHeader';
import { monthLabel, pct, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { listAdminProducts } from '@/lib/services/products-admin';
import { dhakaToday, getProductProfit, type ProductProfit } from '@/lib/services/reports';

export const metadata = { title: 'পণ্য' };

const RANGES = [
  ['month', 'এই মাস'], ['last', 'গত মাস'], ['3m', 'শেষ ৩ মাস'], ['year', 'এই বছর'], ['all', 'সব সময়'],
] as const;
type Range = (typeof RANGES)[number][0];

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

function rangeBounds(range: Range): { from: string; to: string; label: string } {
  const now = currentMonth(), today = dhakaToday();
  switch (range) {
    case 'last': { const m = shiftMonth(now, -1); return { ...monthBounds(m), label: monthLabel(m) }; }
    case '3m': return { from: monthBounds(shiftMonth(now, -2)).from, to: today, label: `${monthLabel(shiftMonth(now, -2))} থেকে আজ পর্যন্ত` };
    case 'year': return { from: `${now.slice(0, 4)}-01-01`, to: today, label: `${now.slice(0, 4)} সালের শুরু থেকে আজ পর্যন্ত` };
    case 'all': return { from: '2000-01-01', to: today, label: 'শুরু থেকে আজ পর্যন্ত' };
    default: return { ...monthBounds(now), label: monthLabel(now) };
  }
}

/** Colour band for a margin: low (<10%), fair (<25%), good. */
const marginTone = (m: number | null) => (m === null ? '' : m < 10 ? 'bad' : m < 25 ? 'fair' : 'good');

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireRole(MANAGEMENT);
  const requested = (await searchParams).range;
  const range: Range = RANGES.some(([k]) => k === requested) ? (requested as Range) : 'month';
  const { from, to, label } = rangeBounds(range);
  const [products, { products: profit, discount }] = await Promise.all([listAdminProducts(), getProductProfit(from, to)]);

  const none: ProductProfit = { productId: 0, online: { qty: 0, revenue: 0, cogs: 0 }, wholesale: { qty: 0, revenue: 0, cogs: 0 }, revenue: 0, cogs: 0, profit: 0, marginPct: null };
  const rows = products
    .map((p) => ({ ...p, stats: profit.get(p.id) ?? none }))
    .sort((a, b) => Number(b.active) - Number(a.active) || b.stats.profit - a.stats.profit || b.stats.revenue - a.stats.revenue);
  const sum = (f: (s: ProductProfit) => number) => rows.reduce((t, r) => t + f(r.stats), 0);
  const online = sum((s) => s.online.revenue), wholesale = sum((s) => s.wholesale.revenue);
  const revenue = online + wholesale, cogs = sum((s) => s.cogs), totalProfit = revenue - cogs;
  const margin = revenue > 0 ? (totalProfit / revenue) * 100 : null;
  const best = rows.find((r) => r.stats.revenue > 0);

  return (
    <>
      <PageHeader icon="products" title="পণ্য" subtitle="সব পণ্য, আর কোনটা থেকে কত বিক্রি, কত খরচ আর কত লাভ হলো।">
        <Link className="btn primary" href="/admin/products/new">+ নতুন পণ্য</Link>
      </PageHeader>

      <nav className="tabs" aria-label="সময়">
        {RANGES.map(([key, text]) => (
          <Link key={key} href={key === 'month' ? '/admin/products' : `/admin/products?range=${key}`} aria-current={range === key ? 'page' : undefined}>{text}</Link>
        ))}
      </nav>

      <div className="kpis">
        <div className="kpi"><span className="kpi-icon"><AdminIcon name="orders" /></span><span className="kpi-label">মোট বিক্রি</span><strong>{tk(revenue)}</strong>
          <small>অনলাইন {tk(online)} · পাইকারি {tk(wholesale)}</small></div>
        <div className="kpi"><span className="kpi-icon"><AdminIcon name="purchase" /></span><span className="kpi-label">খরচ (কেনা / উৎপাদন দামে)</span><strong>{tk(cogs)}</strong>
          <small>যা বিক্রি হয়েছে শুধু তার খরচ</small></div>
        <div className={`kpi highlight ${totalProfit < 0 ? 'bad' : 'good'}`}><span className="kpi-icon"><AdminIcon name="money" /></span><span className="kpi-label">লাভ</span><strong>{tk(totalProfit)}</strong>
          <small>{best ? <>সবচেয়ে বেশি লাভ: {best.name}</> : 'এই সময়ে কোনো বিক্রি নেই'}</small></div>
        <div className="kpi"><span className="kpi-icon"><AdminIcon name="report" /></span><span className="kpi-label">গড় মার্জিন</span><strong>{pct(margin)}</strong>
          <small>লাভ ÷ বিক্রি</small></div>
      </div>
      <p className="muted small">{label}। অনলাইন বিক্রি = ডেলিভারি হওয়া অর্ডার।
        {discount > 0 && <> কুপন ছাড় মোট {tk(discount)} পুরো অর্ডারে দেওয়া, তাই পণ্যভিত্তিক লাভে ধরা হয়নি; <Link href="/admin/reports">মাসিক রিপোর্টে</Link> বাদ দেওয়া আছে।</>}</p>

      <div className="pcards">
        {rows.map((p) => {
          const s = p.stats;
          const unitProfit = p.sellingPrice - p.avgCostPrice;
          const low = p.active && p.stockQty <= p.lowStockThreshold;
          return (
            <article key={p.id} className={`pcard${p.active ? '' : ' off'}`}>
              <Link href={`/admin/products/${p.id}`} className="pcard-img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.image ? <img src={p.image} alt="" /> : <span className="pcard-noimg"><AdminIcon name="products" size={28} /></span>}
                <span className="pcard-tags">
                  {!p.active && <span className="badge">লুকানো</span>}
                  {low && <span className="badge low">স্টক কম</span>}
                </span>
              </Link>
              <div className="pcard-body">
                <div className="pcard-head">
                  <h3><Link href={`/admin/products/${p.id}`}>{p.name}</Link></h3>
                  <strong className="pcard-price">{tk(p.sellingPrice)}</strong>
                </div>
                <p className="muted small">{p.categoryName ?? 'ক্যাটাগরি নেই'} · স্টক {p.stockQty}
                  {p.avgCostPrice > 0 && <> · এখন প্রতি ইউনিটে লাভ {tk(unitProfit)}</>}</p>

                {s.revenue > 0 ? (
                  <>
                    <div className="pcard-channels">
                      <div><span>অনলাইন</span><strong>{s.online.qty}টি</strong><small>{tk(s.online.revenue)}</small></div>
                      <div><span>পাইকারি</span><strong>{s.wholesale.qty}টি</strong><small>{tk(s.wholesale.revenue)}</small></div>
                    </div>
                    <dl className="pcard-money">
                      <div><dt>বিক্রি</dt><dd>{tk(s.revenue)}</dd></div>
                      <div><dt>খরচ</dt><dd>{tk(s.cogs)}</dd></div>
                      <div><dt>লাভ</dt><dd className={s.profit < 0 ? 'neg' : 'pos'}>{tk(s.profit)}</dd></div>
                    </dl>
                    <div className={`margin-bar ${marginTone(s.marginPct)}`} role="img" aria-label={`মার্জিন ${pct(s.marginPct)}`}>
                      <span style={{ width: `${Math.max(0, Math.min(100, s.marginPct ?? 0))}%` }} />
                      <em>মার্জিন {pct(s.marginPct)}</em>
                    </div>
                  </>
                ) : <p className="pcard-empty">এই সময়ে বিক্রি হয়নি</p>}
              </div>
              <div className="pcard-foot">
                <Link href={`/admin/products/${p.id}`}>সম্পাদনা</Link>
                <Link href={`/admin/inventory/${p.id}`}>স্টকের ইতিহাস</Link>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
