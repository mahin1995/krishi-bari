import Link from 'next/link';
import { dateTime, tk } from '@/lib/admin/format';
import { listOrders } from '@/lib/services/orders-admin';
import { ORDER_STATUSES, type OrderStatus } from '@/lib/services/orders';

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  const sp = await searchParams;
  const status = ORDER_STATUSES.includes(sp.status as OrderStatus) ? (sp.status as OrderStatus) : undefined;
  const { orders, total, page, pageSize, counts } = await listOrders({ status, q: sp.q, page: Number(sp.page) || 1 });
  const href = (p: Record<string, string | undefined>) => {
    const qs = new URLSearchParams(Object.entries({ status, q: sp.q, ...p }).filter(([, v]) => v) as [string, string][]);
    return `/admin/orders${qs.size ? `?${qs}` : ''}`;
  };

  return (
    <>
      <h1>Orders</h1>
      <nav className="tabs" aria-label="Filter by status">
        <Link href={href({ status: undefined, page: undefined })} aria-current={!status ? 'page' : undefined}>All</Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={href({ status: s, page: undefined })} aria-current={status === s ? 'page' : undefined}>
            {s} ({counts[s] ?? 0})
          </Link>
        ))}
      </nav>
      <form className="toolbar" method="get">
        {status && <input type="hidden" name="status" value={status} />}
        <label>Search <input name="q" defaultValue={sp.q} placeholder="Phone, name or order #" /></label>
        <button className="btn" type="submit">Search</button>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr><th>#</th><th>Date</th><th>Customer</th><th>Phone</th><th>Zone</th><th className="num">Items</th><th className="num">Total</th><th>Status</th></tr></thead>
          <tbody>
            {orders.length === 0 && <tr><td colSpan={8} className="muted">No orders.</td></tr>}
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/admin/orders/${o.id}`}>#{o.id}</Link></td>
                <td>{dateTime(o.createdAt)}</td><td>{o.customer}</td><td>{o.phone}</td><td>{o.zone}</td>
                <td className="num">{o.items}</td><td className="num">{tk(o.total)}</td>
                <td><span className={`badge ${o.status}`}>{o.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="toolbar">
        {page > 1 && <Link className="btn" href={href({ page: String(page - 1) })}>← Newer</Link>}
        <span className="muted">Page {page} of {Math.max(1, Math.ceil(total / pageSize))} · {total} orders</span>
        {page * pageSize < total && <Link className="btn" href={href({ page: String(page + 1) })}>Older →</Link>}
      </div>
    </>
  );
}
