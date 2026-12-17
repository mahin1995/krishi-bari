import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { notFound } from 'next/navigation';
import { changeOrderStatusAction, createRefundAction, deleteRefundAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { DeletedNote, SoftDeleteForm } from '@/components/admin/SoftDelete';
import { dateTime, tk } from '@/lib/admin/format';
import { ORDER_STATUS_LABELS } from '@/lib/admin/labels';
import { EVERYONE, MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { getOrder } from '@/lib/services/orders-admin';
import { TRANSITIONS } from '@/lib/services/orders';
import { getOrderRefunds } from '@/lib/services/refunds';
import { dhakaToday } from '@/lib/services/reports';

const LABEL = { CONFIRMED: '✓ নিশ্চিত করুন', SHIPPED: '🚚 পাঠানো হয়েছে', DELIVERED: '✓ ডেলিভারি হয়েছে — অর্ডার সম্পূর্ণ', CANCELLED: 'অর্ডার বাতিল', PENDING: '' } as const;

/** What to do now, per status. */
const HINT = {
  PENDING: 'ক্রেতাকে ফোন করে অর্ডারটা নিশ্চিত করুন। নিশ্চিত করলে মাল বুক হবে (স্টক থেকে আলাদা রাখা হবে)।',
  CONFIRMED: 'মাল প্যাক করে কুরিয়ার বা ডেলিভারিম্যানকে দিলে "পাঠানো হয়েছে" চাপুন।',
  SHIPPED: 'ক্রেতা মাল আর টাকা বুঝিয়ে দিলে "ডেলিভারি হয়েছে" চাপুন। তখন স্টক কমবে আর টাকা ক্যাশ বইয়ে ঢুকবে। কুরিয়ার মাল ফেরত আনলে বাতিল করুন।',
  DELIVERED: 'অর্ডার সম্পূর্ণ। স্টক কমেছে আর টাকা ক্যাশ বইয়ে ঢুকেছে।',
  CANCELLED: 'অর্ডারটা বাতিল হয়েছে। বুক করা মাল আবার বিক্রির জন্য খালি হয়েছে।',
} as const;
const STEPS = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED'] as const;

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireRole(EVERYONE);
  const order = await getOrder(Number((await params).id));
  if (!order) notFound();
  const next = TRANSITIONS[order.status];
  const showCost = admin.role !== 'STAFF';
  const canRefund = MANAGEMENT.includes(admin.role) && order.status === 'DELIVERED';
  const refundInfo = canRefund ? await getOrderRefunds(order.id) : null;
  const refundLeft = refundInfo ? Math.round((order.total - refundInfo.refunded) * 100) / 100 : 0;

  return (
    <>
      <PageHeader icon="orders" title={<>অর্ডার #{order.id} <span className={`badge ${order.status}`}>{ORDER_STATUS_LABELS[order.status]}</span></>} subtitle={dateTime(order.createdAt)}>
        <Link className="btn ghost" href="/admin/orders">← সব অর্ডার</Link>
      </PageHeader>
      {order.status !== 'CANCELLED' && (
        <ol className="order-steps" aria-label="অর্ডারের ধাপ">
          {STEPS.map((st, i) => {
            const at = STEPS.indexOf(order.status as (typeof STEPS)[number]);
            const when = [order.createdAt, order.confirmedAt, order.shippedAt, order.deliveredAt][i];
            const cls = i < at || order.status === 'DELIVERED' ? 'done' : i === at ? 'current' : '';
            return <li key={st} className={cls} aria-current={i === at ? 'step' : undefined}>{ORDER_STATUS_LABELS[st]}{when && <small>{dateTime(when)}</small>}</li>;
          })}
        </ol>
      )}
      <section className={`card next-step${order.status === 'DELIVERED' ? ' done' : order.status === 'CANCELLED' ? ' cancel' : ''}`}>
        <h2>{next.length > 0 ? 'পরের ধাপ' : 'অবস্থা'}</h2>
        <p className="muted">{HINT[order.status]}</p>
        {next.length > 0 && (
          <ActionForm action={changeOrderStatusAction} className="form-actions">
            <input type="hidden" name="id" value={order.id} />
            {next.map((s) => (
              <SubmitButton key={s} name="status" value={s} className={s === 'CANCELLED' ? 'btn danger' : 'btn primary'}>{LABEL[s]}</SubmitButton>
            ))}
          </ActionForm>
        )}
        {canRefund && <p className="small" style={{ marginTop: 8 }}><a href="#refund">টাকা বা মাল ফেরত দিতে হলে নিচে রিফান্ড অংশ দেখুন ↓</a></p>}
      </section>
      <div className="grid-2">
        <section className="card">
          <h2>ক্রেতা</h2>
          <p><strong>{order.customer}</strong><br /><a href={`tel:${order.phone}`}>{order.phone}</a><br />{order.address}</p>
          <p className="muted">এলাকা: {order.zone}</p>
          {order.status === 'CANCELLED' && <><h2>সময়রেখা</h2>
          <p className="muted">
            অর্ডার হয়েছে {dateTime(order.createdAt)}<br />নিশ্চিত {dateTime(order.confirmedAt)}<br />পাঠানো {dateTime(order.shippedAt)}<br />
            ডেলিভারি {dateTime(order.deliveredAt)}{order.cancelledAt && <><br />বাতিল {dateTime(order.cancelledAt)}</>}
          </p></>}
        </section>
        <section>
          <div className="table-wrap">
            <table>
              <thead><tr><th>পণ্য</th><th className="num">পরিমাণ</th><th className="num">দাম</th>{showCost && <th className="num">খরচ</th>}<th className="num">মোট</th></tr></thead>
              <tbody>
                {order.lines.map((l, i) => (
                  <tr key={i}><td>{l.name}</td><td className="num">{l.qty}</td><td className="num">{tk(l.sell)}</td>{showCost && <td className="num">{tk(l.cost)}</td>}<td className="num">{tk(l.sell * l.qty)}</td></tr>
                ))}
                <tr><td colSpan={showCost ? 4 : 3}>পণ্যের মোট</td><td className="num">{tk(order.subtotal)}</td></tr>
                {order.discount > 0 && <tr><td colSpan={showCost ? 4 : 3}>কুপন ছাড় {order.couponCode && <code>{order.couponCode}</code>}</td><td className="num neg">− {tk(order.discount)}</td></tr>}
                <tr><td colSpan={showCost ? 4 : 3}>ডেলিভারি চার্জ</td><td className="num">{tk(order.deliveryCharge)}</td></tr>
                <tr className="total"><th colSpan={showCost ? 4 : 3}>সর্বমোট</th><th className="num">{tk(order.total)}</th></tr>
                {showCost && <tr><td colSpan={4}><span className="muted">মোট লাভ (অর্ডারের সময়ের দামে{order.discount > 0 ? ", ছাড় বাদে" : ""})</span></td><td className="num">{tk(order.grossProfit)}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {refundInfo && (
        <section className="card" id="refund">
          <h2>রিফান্ড / মাল ফেরত</h2>
          <p className="muted">
            ক্রেতাকে টাকা ফেরত দিলে লিখুন। ভালো অবস্থায় ফেরত আসা মাল স্টকে ফিরবে; নষ্ট ফেরত এলে স্টকে ফিরবে না, তার খরচ ক্ষতি হিসেবে থাকবে।
            ফেরতের টাকা ক্যাশ থেকে বের হবে আর বিক্রি থেকে বাদ যাবে। এখন পর্যন্ত ফেরত: <strong>{tk(refundInfo.refunded)}</strong> · আরও দেওয়া যায়: <strong>{tk(refundLeft)}</strong>
          </p>
          {refundLeft > 0 || refundInfo.items.some((i) => i.sold > i.returned) ? (
            <ActionForm action={createRefundAction} resetOnSuccess>
              <input type="hidden" name="orderId" value={order.id} />
              <div className="table-wrap">
                <table>
                  <thead><tr><th>পণ্য</th><th className="num">বিক্রি</th><th className="num">আগে ফেরত</th><th>ভালো ফেরত (স্টকে যাবে)</th><th>নষ্ট ফেরত</th></tr></thead>
                  <tbody>
                    {refundInfo.items.map((i) => {
                      const max = i.sold - i.returned;
                      return (
                        <tr key={i.productId}>
                          <td>{i.name} <span className="muted">(৳{i.unitPrice}/টি)</span></td><td className="num">{i.sold}</td><td className="num">{i.returned}</td>
                          <td><input name={`good_${i.productId}`} type="number" min={0} max={max} step={1} placeholder="0" disabled={max === 0} style={{ width: 90 }} aria-label={`${i.name}: ভালো ফেরত`} /></td>
                          <td><input name={`bad_${i.productId}`} type="number" min={0} max={max} step={1} placeholder="0" disabled={max === 0} style={{ width: 90 }} aria-label={`${i.name}: নষ্ট ফেরত`} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="form-grid">
                <label>ফেরত টাকা (৳)<input name="amount" type="number" min={0} max={refundLeft} step="0.01" placeholder="0" /></label>
                <label>তারিখ<input name="date" type="date" required defaultValue={dhakaToday()} /></label>
                <label className="wide">কারণ<input name="reason" required minLength={3} maxLength={300} placeholder="যেমন: একটা বোতল ফুটো ছিল" /></label>
              </div>
              <div className="form-actions"><SubmitButton className="btn danger">রিফান্ড সংরক্ষণ করুন</SubmitButton></div>
            </ActionForm>
          ) : <p className="muted">এই অর্ডারের পুরো টাকা ও সব মাল ফেরত দেওয়া হয়ে গেছে।</p>}
          {refundInfo.refunds.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 16 }}>
              <table>
                <thead><tr><th>তারিখ</th><th className="num">টাকা</th><th>ফেরত মাল</th><th>কারণ</th><th>লিখেছেন</th><th></th></tr></thead>
                <tbody>
                  {refundInfo.refunds.map((r) => (
                    <tr key={r.id} className={r.deleted ? 'deleted' : undefined}>
                      <td>{r.date}</td><td className="num">{tk(r.amount)}</td><td className="wrap">{r.items || '—'}</td><td className="wrap">{r.reason}</td><td>{r.createdBy}</td>
                      <td>{r.deleted ? <DeletedNote reason={r.deleteReason} by={r.deletedBy} /> : <SoftDeleteForm action={deleteRefundAction} id={r.id} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}
