import Link from 'next/link';
import { notFound } from 'next/navigation';
import { addProductionEntryAction, recordDamageAction, recordPurchaseAction, recordWholesaleAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { PageHeader } from '@/components/admin/PageHeader';
import { dateTime, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listVendors } from '@/lib/services/catalog-admin';
import { listStockMovements } from '@/lib/services/inventory';
import { suggestedUnitCosts } from '@/lib/services/production';
import { dhakaToday, getInventory } from '@/lib/services/reports';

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

const TABS = [
  ['buy', 'মাল কেনা', 'স্টক বাড়বে'],
  ['make', 'নিজে তৈরি', 'স্টক বাড়বে'],
  ['sell', 'পাইকারি বিক্রি', 'স্টক কমবে'],
  ['damage', 'নষ্ট মাল', 'স্টক কমবে'],
] as const;
type Tab = (typeof TABS)[number][0];

export default async function ProductStockPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ do?: string }> }) {
  await requireRole(MANAGEMENT);
  const id = Number((await params).id);
  const requested = (await searchParams).do;
  const tab: Tab = TABS.some(([key]) => key === requested) ? (requested as Tab) : 'buy';
  const [inventory, moves, vendors, suggested] = await Promise.all([getInventory(), listStockMovements(id, 100), listVendors(), suggestedUnitCosts()]);
  const p = inventory.find((i) => i.id === id);
  if (!p) notFound();
  const today = dhakaToday();
  const dateField = (name: string) => <label>তারিখ<input name={name} type="date" required defaultValue={today} max={today} /></label>;
  const vendorField = (label: string) => vendors.length === 0
    ? <p className="wide muted">আগে <Link href="/admin/vendors">সরবরাহকারী ও ক্রেতা</Link> পাতায় নাম যোগ করুন।</p>
    : (
      <label>{label}
        <select name="vendorId" required defaultValue="">
          <option value="" disabled>বেছে নিন…</option>
          {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      </label>
    );

  return (
    <>
      <PageHeader icon="stock" title={p.name} subtitle="এই পণ্যের মাল কেনা, নিজে তৈরি, পাইকারি বিক্রি আর নষ্ট মাল: সব এখান থেকে।">
        <Link className="btn ghost" href="/admin/inventory">← সব স্টক</Link>
      </PageHeader>

      <div className="kpis">
        <div className="kpi"><span className="kpi-label">স্টকে আছে</span><strong>{p.stockQty}</strong>{p.lowStock && <small>স্টক কম</small>}</div>
        <div className="kpi"><span className="kpi-label">অর্ডারে বুকড</span><strong>{p.booked}</strong><small>ডেলিভারি হলে বের হবে</small></div>
        <div className={`kpi${p.available <= 0 ? ' neg' : ''}`}><span className="kpi-label">বিক্রি করা যাবে</span><strong>{p.available}</strong></div>
        <div className="kpi"><span className="kpi-label">গড় ক্রয়মূল্য</span><strong>{p.avgCostPrice > 0 ? tk(p.avgCostPrice) : '—'}</strong><small>বিক্রয়মূল্য {tk(p.sellingPrice)}</small></div>
      </div>

      <nav className="tabs" aria-label="কী করবেন">
        {TABS.map(([key, label, hint]) => (
          <Link key={key} href={`/admin/inventory/${id}?do=${key}`} aria-current={tab === key ? 'page' : undefined} scroll={false}>
            {label} <span className="tab-hint">({hint})</span>
          </Link>
        ))}
      </nav>

      {tab === 'buy' && (
        <ActionForm action={recordPurchaseAction} className="card" resetOnSuccess>
          <h2>মাল কেনা (বাইরে থেকে)</h2>
          <input type="hidden" name="productId" value={id} />
          <div className="form-grid">
            {vendorField('কার কাছ থেকে কিনলেন')}
            <label>কত ইউনিট<input name="qty" type="number" min={1} step={1} required /></label>
            <label>প্রতিটির কেনা দাম (৳)<input name="buyingPrice" type="number" min={0} step="0.01" required /></label>
            {dateField('purchaseDate')}
            <label className="wide">নোট<input name="note" maxLength={500} /></label>
          </div>
          <p className="muted">স্টক বাড়বে, গড় ক্রয়মূল্য নতুন করে হিসাব হবে, টাকা ক্যাশ থেকে বের হবে। একসাথে কয়েকটা পণ্য কিনলে <Link href="/admin/purchases">মাল কেনা</Link> পাতা ব্যবহার করুন।</p>
          <div className="form-actions"><SubmitButton disabled={vendors.length === 0}>কেনা সংরক্ষণ করুন</SubmitButton></div>
        </ActionForm>
      )}

      {tab === 'make' && (
        <ActionForm action={addProductionEntryAction} className="card" resetOnSuccess>
          <h2>নিজে তৈরি / চাষ</h2>
          <input type="hidden" name="productId" value={id} />
          <div className="form-grid">
            <label>কত ইউনিট তৈরি হলো<input name="qty" type="number" min={1} step={1} required /></label>
            <label title="মাস বন্ধ করলে আসল খরচ হিসাব হবে">আনুমানিক খরচ / ইউনিট (৳)<input name="unitCost" type="number" min={0} step="0.01" required defaultValue={suggested.get(id) ?? 0} /></label>
            {dateField('date')}
            <label className="wide">নোট<input name="note" maxLength={500} placeholder="যেমন: ২ নম্বর ঘর থেকে" /></label>
          </div>
          <p className="muted">স্টক বাড়বে। মাসের আসল উৎপাদন খরচ (স্পন, শ্রমিক, বিদ্যুৎ…) <Link href="/admin/production">নিজে তৈরি (উৎপাদন)</Link> পাতায় লিখুন।</p>
          <div className="form-actions"><SubmitButton>উৎপাদন যোগ করুন</SubmitButton></div>
        </ActionForm>
      )}

      {tab === 'sell' && (
        <ActionForm action={recordWholesaleAction} className="card" resetOnSuccess>
          <h2>পাইকারি বিক্রি (দোকান / ব্যবসায়ীর কাছে)</h2>
          <input type="hidden" name="productId" value={id} />
          <div className="form-grid">
            {vendorField('কার কাছে বিক্রি করলেন')}
            <label>কত ইউনিট (সর্বোচ্চ {Math.max(p.available, 0)})<input name="qty" type="number" min={1} max={Math.max(p.available, 1)} step={1} required /></label>
            <label>প্রতিটির বিক্রয় দাম (৳)<input name="price" type="number" min={0} step="0.01" required /></label>
            {dateField('date')}
            <label className="wide">নোট<input name="note" maxLength={500} /></label>
          </div>
          <p className="muted">স্টক কমবে, টাকা ক্যাশে ঢুকবে, লাভ রিপোর্টে আসবে। খরচ ধরা হবে গড় ক্রয়মূল্যে ({tk(p.avgCostPrice)})। অনলাইন অর্ডারে বুক করা মাল বিক্রি করা যাবে না।</p>
          <div className="form-actions"><SubmitButton disabled={vendors.length === 0 || p.available <= 0}>বিক্রি সংরক্ষণ করুন</SubmitButton></div>
        </ActionForm>
      )}

      {tab === 'damage' && (
        <ActionForm action={recordDamageAction} className="card" resetOnSuccess>
          <h2>নষ্ট মাল (পচা / ভাঙা / মেয়াদ শেষ)</h2>
          <input type="hidden" name="productId" value={id} />
          <div className="form-grid">
            <label>কত ইউনিট (সর্বোচ্চ {Math.max(p.stockQty, 0)})<input name="qty" type="number" min={1} max={Math.max(p.stockQty, 1)} step={1} required /></label>
            {dateField('date')}
            <label className="wide">কী হয়েছে<input name="reason" required minLength={3} maxLength={300} placeholder="যেমন: ইঁদুরে কেটেছে, পচে গেছে" /></label>
          </div>
          <p className="muted">দাম দিতে হবে না: গড় ক্রয়মূল্য ({tk(p.avgCostPrice)}) ধরে ক্ষতি হিসাব হবে।</p>
          <div className="form-actions"><SubmitButton className="btn danger" disabled={p.stockQty <= 0}>স্টক থেকে বাদ দিন</SubmitButton></div>
        </ActionForm>
      )}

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
