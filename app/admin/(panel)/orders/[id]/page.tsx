import Link from 'next/link';
import { notFound } from 'next/navigation';
import { changeOrderStatusAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { dateTime, tk } from '@/lib/admin/format';
import { getOrder } from '@/lib/services/orders-admin';
import { TRANSITIONS } from '@/lib/services/orders';

const LABEL = { CONFIRMED: 'Confirm (deduct stock)', SHIPPED: 'Mark shipped', DELIVERED: 'Mark delivered', CANCELLED: 'Cancel order', PENDING: '' } as const;

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const order = await getOrder(Number((await params).id));
  if (!order) notFound();
  const next = TRANSITIONS[order.status];

  return (
    <>
      <div className="page-head">
        <h1>Order #{order.id} <span className={`badge ${order.status}`}>{order.status}</span></h1>
        <Link href="/admin/orders">← All orders</Link>
      </div>
      <div className="grid-2">
        <section className="card">
          <h2>Customer</h2>
          <p><strong>{order.customer}</strong><br /><a href={`tel:${order.phone}`}>{order.phone}</a><br />{order.address}</p>
          <p className="muted">Zone: {order.zone}</p>
          <h2>Timeline</h2>
          <p className="muted">
            Created {dateTime(order.createdAt)}<br />Confirmed {dateTime(order.confirmedAt)}<br />Shipped {dateTime(order.shippedAt)}<br />
            Delivered {dateTime(order.deliveredAt)}{order.cancelledAt && <><br />Cancelled {dateTime(order.cancelledAt)}</>}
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
              <thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Unit cost</th><th className="num">Line total</th></tr></thead>
              <tbody>
                {order.lines.map((l, i) => (
                  <tr key={i}><td>{l.name}</td><td className="num">{l.qty}</td><td className="num">{tk(l.sell)}</td><td className="num">{tk(l.cost)}</td><td className="num">{tk(l.sell * l.qty)}</td></tr>
                ))}
                <tr><td colSpan={4}>Subtotal</td><td className="num">{tk(order.subtotal)}</td></tr>
                <tr><td colSpan={4}>Delivery charge</td><td className="num">{tk(order.deliveryCharge)}</td></tr>
                <tr><th colSpan={4}>Total</th><th className="num">{tk(order.total)}</th></tr>
                <tr><td colSpan={4} className="muted">Gross profit (prices at order time)</td><td className="num">{tk(order.grossProfit)}</td></tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
