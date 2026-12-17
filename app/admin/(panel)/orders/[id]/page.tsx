import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { notFound } from 'next/navigation';
import { changeOrderStatusAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { dateTime, tk } from '@/lib/admin/format';
import { ORDER_STATUS_LABELS } from '@/lib/admin/labels';
import { EVERYONE } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { getOrder } from '@/lib/services/orders-admin';
import { TRANSITIONS } from '@/lib/services/orders';

const LABEL = { CONFIRMED: 'নিশ্চিত করুন (স্টক কমবে)', SHIPPED: 'পাঠানো হয়েছে', DELIVERED: 'ডেলিভারি হয়েছে', CANCELLED: 'অর্ডার বাতিল', PENDING: '' } as const;

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireRole(EVERYONE);
  const order = await getOrder(Number((await params).id));
  if (!order) notFound();
  const next = TRANSITIONS[order.status];
  const showCost = admin.role !== 'STAFF';

  return (
    <>
      <PageHeader icon="orders" title={<>অর্ডার #{order.id} <span className={`badge ${order.status}`}>{ORDER_STATUS_LABELS[order.status]}</span></>} subtitle={dateTime(order.createdAt)}>
        <Link className="btn ghost" href="/admin/orders">← সব অর্ডার</Link>
      </PageHeader>
      <div className="grid-2">
        <section className="card">
          <h2>ক্রেতা</h2>
          <p><strong>{order.customer}</strong><br /><a href={`tel:${order.phone}`}>{order.phone}</a><br />{order.address}</p>
          <p className="muted">এলাকা: {order.zone}</p>
          <h2>সময়রেখা</h2>
          <p className="muted">
            অর্ডার হয়েছে {dateTime(order.createdAt)}<br />নিশ্চিত {dateTime(order.confirmedAt)}<br />পাঠানো {dateTime(order.shippedAt)}<br />
            ডেলিভারি {dateTime(order.deliveredAt)}{order.cancelledAt && <><br />বাতিল {dateTime(order.cancelledAt)}</>}
          </p>
          {next.length > 0 && (
            <ActionForm action={changeOrderStatusAction} className="form-actions">
              <input type="hidden" name="id" value={order.id} />
              {next.map((s) => (
                <SubmitButton key={s} name="status" value={s} className={s === 'CANCELLED' ? 'btn danger' : 'btn primary'}>{LABEL[s]}</SubmitButton>
              ))}
            </ActionForm>
          )}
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
                <tr><td colSpan={showCost ? 4 : 3}>ডেলিভারি চার্জ</td><td className="num">{tk(order.deliveryCharge)}</td></tr>
                <tr className="total"><th colSpan={showCost ? 4 : 3}>সর্বমোট</th><th className="num">{tk(order.total)}</th></tr>
                {showCost && <tr><td colSpan={4} className="muted">মোট লাভ (অর্ডারের সময়ের দামে)</td><td className="num">{tk(order.grossProfit)}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
