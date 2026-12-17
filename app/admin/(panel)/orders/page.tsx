import Link from 'next/link';
import { changeOrderStatusAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { PageHeader } from '@/components/admin/PageHeader';
import { dateTime, tk } from '@/lib/admin/format';
import { ORDER_ACTION_LABELS, ORDER_STATUS_LABELS } from '@/lib/admin/labels';
import { EVERYONE } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listOrders } from '@/lib/services/orders-admin';
import { ORDER_STATUSES, TRANSITIONS, type OrderStatus } from '@/lib/services/orders';

export const metadata = { title: 'অর্ডার' };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  await requireRole(EVERYONE);
  const sp = await searchParams;
  const status = ORDER_STATUSES.includes(sp.status as OrderStatus) ? (sp.status as OrderStatus) : undefined;
  const { orders, total, page, pageSize, counts } = await listOrders({ status, q: sp.q, page: Number(sp.page) || 1 });
  const href = (p: Record<string, string | undefined>) => {
    const qs = new URLSearchParams(Object.entries({ status, q: sp.q, ...p }).filter(([, v]) => v) as [string, string][]);
    return `/admin/orders${qs.size ? `?${qs}` : ''}`;
  };

  return (
    <>
      <PageHeader icon="orders" title="অর্ডার" subtitle="ধাপ: অপেক্ষমাণ → নিশ্চিত → পাঠানো → ডেলিভারি। ডান পাশের বাটনে এক ক্লিকে পরের ধাপে নিন; বাতিল বা বিস্তারিত দেখতে অর্ডার নম্বরে ক্লিক করুন।" />
      <nav className="tabs" aria-label="অবস্থা অনুযায়ী">
        <Link href={href({ status: undefined, page: undefined })} aria-current={!status ? 'page' : undefined}>সব</Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={href({ status: s, page: undefined })} aria-current={status === s ? 'page' : undefined}>
            {ORDER_STATUS_LABELS[s]} ({counts[s] ?? 0})
          </Link>
        ))}
      </nav>
      <form className="toolbar" method="get">
        {status && <input type="hidden" name="status" value={status} />}
        <label>খুঁজুন <input name="q" defaultValue={sp.q} placeholder="ফোন, নাম বা অর্ডার নম্বর" /></label>
        <button className="btn" type="submit">খুঁজুন</button>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr><th>#</th><th>তারিখ</th><th>ক্রেতা</th><th>ফোন</th><th>এলাকা</th><th className="num">পণ্য</th><th className="num">মোট</th><th>অবস্থা</th><th>পরের ধাপ</th></tr></thead>
          <tbody>
            {orders.length === 0 && <tr><td colSpan={9} className="muted">কোনো অর্ডার নেই।</td></tr>}
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/admin/orders/${o.id}`}>#{o.id}</Link></td>
                <td>{dateTime(o.createdAt)}</td><td><Link href={`/admin/orders/${o.id}`}>{o.customer}</Link></td><td>{o.phone}</td><td>{o.zone}</td>
                <td className="num">{o.items}</td><td className="num">{tk(o.total)}</td>
                <td><span className={`badge ${o.status}`}>{ORDER_STATUS_LABELS[o.status]}</span></td>
                <td>{(() => {
                  const step = TRANSITIONS[o.status].find((s) => s !== 'CANCELLED');
                  if (!step) return <Link className="btn small ghost" href={`/admin/orders/${o.id}`}>দেখুন</Link>;
                  return (
                    <ActionForm action={changeOrderStatusAction} className="row-action"
                      confirm={step === 'DELIVERED' ? `অর্ডার #${o.id} ডেলিভারি হয়েছে? স্টক কমবে আর ${tk(o.total)} ক্যাশে ঢুকবে।` : undefined}>
                      <input type="hidden" name="id" value={o.id} />
                      <SubmitButton name="status" value={step} className="btn small primary">{ORDER_ACTION_LABELS[step]} →</SubmitButton>
                    </ActionForm>
                  );
                })()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="toolbar">
        {page > 1 && <Link className="btn" href={href({ page: String(page - 1) })}>← নতুনগুলো</Link>}
        <span className="muted">পাতা {page} / {Math.max(1, Math.ceil(total / pageSize))} · মোট {total}টি অর্ডার</span>
        {page * pageSize < total && <Link className="btn" href={href({ page: String(page + 1) })}>পুরোনোগুলো →</Link>}
      </div>
    </>
  );
}
