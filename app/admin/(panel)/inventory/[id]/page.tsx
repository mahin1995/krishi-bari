import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/admin/PageHeader';
import { dateTime, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listStockMovements } from '@/lib/services/inventory';
import { getInventory } from '@/lib/services/reports';
import { StockHelp } from '@/components/admin/StockHelp';

const REF_LABELS: Record<string, string> = {
  PURCHASE: 'মাল কেনা', PURCHASE_DELETED: 'কেনা মুছে ফেলা', PRODUCTION: 'নিজে তৈরি', PRODUCTION_DELETED: 'উৎপাদন মুছে ফেলা',
  ORDER: 'অনলাইন অর্ডার', WHOLESALE: 'পাইকারি বিক্রি', WHOLESALE_DELETED: 'পাইকারি বিক্রি মুছে ফেলা',
  DAMAGE: 'নষ্ট মাল', DAMAGE_DELETED: 'নষ্ট মাল মুছে ফেলা', REFUND: 'রিফান্ডে ফেরত মাল', REFUND_DELETED: 'রিফান্ড মুছে ফেলা',
  MANUAL: 'স্টক সমন্বয়', OPENING: 'শুরুর স্টক',
};
const refLink = (refType: string | null, refId: number | null) => {
  if (refType === 'ORDER' && refId) return `/admin/orders/${refId}`;
  if (refType?.startsWith('PURCHASE')) return '/admin/purchases?deleted=1';
  if (refType?.startsWith('PRODUCTION')) return '/admin/production?deleted=1';
  if (refType?.startsWith('WHOLESALE')) return '/admin/wholesale?deleted=1';
  if (refType?.startsWith('DAMAGE')) return '/admin/damages?deleted=1';
  return null;
};

export default async function StockHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(MANAGEMENT);
  const id = Number((await params).id);
  const [inventory, moves] = await Promise.all([getInventory(), listStockMovements(id, 100)]);
  const p = inventory.find((i) => i.id === id);
  if (!p) notFound();

  return (
    <>
      <PageHeader icon="stock" title={p.name} subtitle="এই পণ্যের স্টক কবে, কী কারণে বেড়েছে বা কমেছে।">
        <Link className="btn ghost" href="/admin/inventory">← সব স্টক</Link>
      </PageHeader>

      <div className="kpis">
        <div className="kpi"><span className="kpi-label">স্টকে আছে</span><strong>{p.stockQty}</strong>{p.lowStock && <small>স্টক কম</small>}</div>
        <div className="kpi"><span className="kpi-label">অর্ডারে বুকড</span><strong>{p.booked}</strong><small>ডেলিভারি হলে বের হবে</small></div>
        <div className={`kpi${p.available <= 0 ? ' neg' : ''}`}><span className="kpi-label">বিক্রি করা যাবে</span><strong>{p.available}</strong></div>
        <div className="kpi"><span className="kpi-label">গড় ক্রয়মূল্য</span><strong>{p.avgCostPrice > 0 ? tk(p.avgCostPrice) : '—'}</strong><small>বিক্রয়মূল্য {tk(p.sellingPrice)}</small></div>
      </div>

      <StockHelp />
      <h2>স্টকের ইতিহাস</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>সময়</th><th>কারণ</th><th className="num">পরিবর্তন</th><th>নোট</th></tr></thead>
          <tbody>
            {moves.length === 0 && <tr><td colSpan={4} className="muted">এখনো কোনো স্টক পরিবর্তন নেই।</td></tr>}
            {moves.map((m) => {
              const href = refLink(m.refType, m.refId);
              const label = `${REF_LABELS[m.refType ?? ''] ?? m.refType ?? '—'}${m.refId ? ` #${m.refId}` : ''}`;
              return (
                <tr key={m.id}>
                  <td>{dateTime(m.createdAt)}</td>
                  <td>{href ? <Link href={href}>{label}</Link> : label}</td>
                  <td className={m.qty > 0 ? 'num pos' : 'num neg'}>{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                  <td className="wrap">{m.note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
