import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { MonthCloseButton, MonthCloseCard } from '@/components/admin/MonthCloseCard';
import { MonthPicker } from '@/components/admin/MonthPicker';
import { monthLabel, pct, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { getMonthClosing } from '@/lib/services/months';
import { getProductionCosting } from '@/lib/services/production';
import { getMonthlySeries, getSpendBreakdown, getSummary, getTopProducts, type SpendKind } from '@/lib/services/reports';

export const metadata = { title: 'মাসিক রিপোর্ট' };

const KIND: Record<SpendKind, string> = { PURCHASE: 'মাল ক্রয়', PRODUCTION: 'উৎপাদন খরচ', EXPENSE: 'অন্যান্য খরচ', DAMAGE: 'নষ্ট মাল' };
const signClass = (n: number) => (n < 0 ? 'num neg' : 'num');

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const admin = await requireRole(MANAGEMENT);
  const isOwner = admin.role === 'OWNER';
  const now = currentMonth();
  const sp = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month ?? '') ? sp.month! : now;
  const { from, to } = monthBounds(month);
  const [s, spend, products, costing, closing, series] = await Promise.all([
    getSummary(from, to), getSpendBreakdown(from, to), getTopProducts(from, to, 100), getProductionCosting(month), getMonthClosing(month),
    getMonthlySeries(month, 12),
  ]);
  const spendTotal = spend.reduce((t, r) => t + r.amount, 0);
  const top = spend[0];
  const byMargin = [...products].filter((p) => p.revenue > 0).sort((a, b) => a.profit / a.revenue - b.profit / b.revenue);
  const weakest = byMargin[0];

  return (
    <>
      <PageHeader icon="report" title={`মাসিক রিপোর্ট: ${monthLabel(month)}`} subtitle="মাসের লাভ-ক্ষতি, খরচ কোথায় বেশি, কোন পণ্যে লাভ কম, আর মাস শেষে হিসাব বন্ধ করা।" />
      <MonthPicker month={month} />
      <MonthCloseCard month={month} closed={closing.closed} currentMonth={now} isOwner={isOwner} />

      <div className="grid-2">
        <section>
          <h2>লাভ-ক্ষতি</h2>
          <div className="table-wrap">
            <table>
              <tbody>
                <tr><td>অনলাইন বিক্রি ({s.orders}টি অর্ডার ডেলিভারি)</td><td className="num">{tk(s.sales)}</td></tr>
                {s.discount > 0 && <tr><td>− কুপন ছাড়</td><td className="num">{tk(s.discount)}</td></tr>}
                {s.wholesale > 0 && <tr><td>+ পাইকারি বিক্রি</td><td className="num">{tk(s.wholesale)}</td></tr>}
                {s.refunds > 0 && <tr><td>− রিফান্ড (ফেরত দেওয়া টাকা)</td><td className="num">{tk(s.refunds)}</td></tr>}
                <tr className="total"><td>নিট বিক্রি</td><td className="num">{tk(s.revenue)}</td></tr>
                <tr><td>− বিক্রিত পণ্যের খরচ{s.restockedCost > 0 && <span className="muted"> (ফেরত আসা ভালো মালের {tk(s.restockedCost)} বাদে)</span>}</td><td className="num">{tk(s.cogs)}</td></tr>
                <tr className="total"><td>মোট লাভ (গ্রস) <span className="muted">· মার্জিন {pct(s.revenue ? (s.grossProfit / s.revenue) * 100 : null)}</span></td><td className={signClass(s.grossProfit)}>{tk(s.grossProfit)}</td></tr>
                <tr><td>− উৎপাদন খরচ সমন্বয় <span className="muted">(আসল {tk(s.productionCost)} − স্টকে ধরা {tk(s.productionAbsorbed)})</span></td><td className="num">{tk(s.productionAdjustment)}</td></tr>
                <tr><td>− নষ্ট মাল (ক্ষতি)</td><td className="num">{tk(s.damage)}</td></tr>
                <tr><td>− অন্যান্য খরচ</td><td className="num">{tk(s.expenses)}</td></tr>
                <tr className="total"><td>নিট লাভ</td><td className={signClass(s.netProfit)}>{tk(s.netProfit)}</td></tr>
              </tbody>
            </table>
          </div>
          <p className="muted">অনলাইন বিক্রি ধরা হয় শুধু ডেলিভারি হওয়া অর্ডার থেকে; ডেলিভারি চার্জ বিক্রিতে ধরা হয় না। রিফান্ড যে তারিখে দেওয়া হয়েছে সেই মাসে বাদ যায়।</p>
        </section>

        <section>
          <h2>এ মাসে টাকা কোথায় গেছে (খরচ কোথায় বেশি)</h2>
          {top && <p className="top-cost">সবচেয়ে বেশি খরচ: <strong>{top.label}</strong> ({KIND[top.kind]}) — {tk(top.amount)}, মোট খরচের {pct(spendTotal ? (top.amount / spendTotal) * 100 : null)}</p>}
          <div className="table-wrap">
            <table>
              <thead><tr><th>ধরন</th><th>খাত / পণ্য</th><th className="num">টাকা</th><th className="num">অংশ</th></tr></thead>
              <tbody>
                {spend.length === 0 && <tr><td colSpan={4} className="muted">এই মাসে কোনো খরচ নেই।</td></tr>}
                {spend.map((r) => (
                  <tr key={`${r.kind}-${r.label}`}><td>{KIND[r.kind]}</td><td>{r.label}</td><td className="num">{tk(r.amount)}</td><td className="num">{pct(spendTotal ? (r.amount / spendTotal) * 100 : null)}</td></tr>
                ))}
                {spend.length > 0 && <tr className="total"><td colSpan={2}>মোট</td><td className="num">{tk(spendTotal)}</td><td></td></tr>}
              </tbody>
            </table>
          </div>
          <p className="muted">&quot;মাল ক্রয়&quot; স্টকে যায়; বিক্রি হলে তবেই লাভ-ক্ষতিতে খরচ হিসেবে আসে।</p>
        </section>
      </div>

      <h2>পণ্য অনুযায়ী লাভ ও মার্জিন</h2>
      {weakest && byMargin.length > 1 && <p className="top-cost">সবচেয়ে কম মার্জিন: <strong>{weakest.name}</strong> — {pct((weakest.profit / weakest.revenue) * 100)}। খরচ বিক্রির {pct((weakest.cogs / weakest.revenue) * 100)}।</p>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>পণ্য</th><th className="num">বিক্রি (পরিমাণ)</th><th className="num">বিক্রি (টাকা)</th><th className="num">খরচ</th><th className="num">লাভ</th><th className="num">মার্জিন</th><th className="num">খরচ / বিক্রি</th></tr></thead>
          <tbody>
            {products.length === 0 && <tr><td colSpan={7} className="muted">এই মাসে কোনো অর্ডার ডেলিভারি হয়নি।</td></tr>}
            {products.map((p) => (
              <tr key={p.productId}>
                <td>{p.name}</td><td className="num">{p.qty}</td><td className="num">{tk(p.revenue)}</td><td className="num">{tk(p.cogs)}</td>
                <td className={signClass(p.profit)}>{tk(p.profit)}</td><td className="num">{pct(p.revenue ? (p.profit / p.revenue) * 100 : null)}</td>
                <td className="num">{pct(p.revenue ? (p.cogs / p.revenue) * 100 : null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {costing.products.length > 0 && (
        <>
          <h2>নিজস্ব উৎপাদন: প্রতি ইউনিট খরচ কোথায় বেশি</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>পণ্য</th><th className="num">উৎপাদন</th><th className="num">আসল / ইউনিট</th><th className="num">বিক্রয়মূল্য</th><th>খাত অনুযায়ী (প্রতি ইউনিট)</th></tr></thead>
              <tbody>
                {costing.products.map((p) => (
                  <tr key={p.productId}>
                    <td>{p.name}</td><td className="num">{p.producedQty}</td><td className="num">{p.actualUnitCost === null ? '—' : tk(p.actualUnitCost)}</td><td className="num">{tk(p.sellingPrice)}</td>
                    <td className="wrap">{p.perUnitByCategory.map((c, i) => <span key={c.category}>{i ? ' · ' : ''}{i === 0 ? <strong>{c.category} {tk(c.perUnit)}</strong> : `${c.category} ${tk(c.perUnit)}`}</span>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">বিস্তারিত: <Link href={`/admin/production?month=${month}`}>নিজস্ব উৎপাদন</Link></p>
        </>
      )}

      <h2>মাস অনুযায়ী সারসংক্ষেপ ও মাস বন্ধ (শেষ ১২ মাস)</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>মাস</th><th className="num">বিক্রি</th><th className="num">মোট লাভ</th><th className="num">উৎপাদন সমন্বয়</th><th className="num">নষ্ট মাল</th><th className="num">অন্যান্য খরচ</th><th className="num">নিট লাভ</th><th>অবস্থা</th>{isOwner && <th></th>}</tr></thead>
          <tbody>
            {series.map((r) => (
              <tr key={r.month}>
                <td><Link href={`/admin/reports?month=${r.month}`}>{monthLabel(r.month)}</Link></td>
                <td className="num">{tk(r.revenue)}</td><td className={signClass(r.grossProfit)}>{tk(r.grossProfit)}</td><td className="num">{tk(r.productionAdjustment)}</td>
                <td className="num">{tk(r.damage)}</td><td className="num">{tk(r.expenses)}</td><td className={signClass(r.netProfit)}>{tk(r.netProfit)}</td>
                <td><span className={`badge ${r.closed ? 'CLOSED' : 'OPEN'}`}>{r.closed ? '🔒 বন্ধ' : r.month === now ? 'চলতি মাস' : 'খোলা'}</span></td>
                {isOwner && <td><MonthCloseButton month={r.month} closed={r.closed} currentMonth={now} isOwner small /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
