import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { notFound } from 'next/navigation';
import { StockHelp } from '@/components/admin/StockHelp';
import { dateTime, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listStockMovements } from '@/lib/services/inventory';
import { getAdminProduct } from '@/lib/services/products-admin';

const REF_LABELS: Record<string, string> = {
  PURCHASE: 'ক্রয়', PURCHASE_DELETED: 'ক্রয় মুছে ফেলা', PRODUCTION: 'নিজস্ব উৎপাদন', PRODUCTION_DELETED: 'উৎপাদন মুছে ফেলা',
  ORDER: 'অর্ডার', MANUAL: 'স্টক সমন্বয়', OPENING: 'শুরুর স্টক',
};
const refLink = (refType: string | null, refId: number | null) =>
  refId && refType === 'ORDER' ? `/admin/orders/${refId}` : refType?.startsWith('PURCHASE') ? '/admin/purchases?deleted=1' : refType?.startsWith('PRODUCTION') ? '/admin/production?deleted=1' : null;

export default async function StockHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(MANAGEMENT);
  const id = Number((await params).id);
  const product = await getAdminProduct(id);
  if (!product) notFound();
  const moves = await listStockMovements(id, 100);
  return (
    <>
      <PageHeader icon="stock" title={`${product.name}: স্টকের ইতিহাস`} subtitle="কবে, কী কারণে স্টক বেড়েছে বা কমেছে।">
        <Link className="btn ghost" href="/admin/inventory">← সব স্টক</Link>
      </PageHeader>
      <p>এখন স্টক <strong>{product.stockQty}</strong> · গড় ক্রয়মূল্য <strong>{tk(product.avgCostPrice)}</strong></p>
      <StockHelp />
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
