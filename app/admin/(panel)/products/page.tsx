import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listAdminProducts } from '@/lib/services/products-admin';

export const metadata = { title: 'পণ্য' };

export default async function ProductsPage() {
  await requireRole(MANAGEMENT);
  const products = await listAdminProducts();
  return (
    <>
      <PageHeader icon="products" title="পণ্য" subtitle="দোকানের সব পণ্য। নাম চাপলে দাম, ছবি আর বিবরণ বদলাতে পারবেন।"><Link className="btn primary" href="/admin/products/new">+ নতুন পণ্য</Link></PageHeader>
      <div className="table-wrap">
        <table>
          <thead><tr><th></th><th>নাম</th><th>ক্যাটাগরি</th><th className="num">দাম</th><th className="num">আগের দাম</th><th className="num">স্টক</th><th>অবস্থা</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className={p.active ? undefined : 'inactive'}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <td>{p.image && <img className="thumb" src={p.image} alt="" />}</td>
                <td><Link href={`/admin/products/${p.id}`}>{p.name}</Link><br /><span className="muted">/{p.slug}</span></td>
                <td>{p.categoryName ?? '—'}</td>
                <td className="num">{tk(p.sellingPrice)}</td><td className="num">{p.compareAtPrice ? tk(p.compareAtPrice) : '—'}</td>
                <td className="num">{p.stockQty}{p.stockQty <= p.lowStockThreshold && <> <span className="badge low">কম</span></>}</td>
                <td>{p.active ? 'চালু' : 'লুকানো'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
