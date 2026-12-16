import Link from 'next/link';
import { tk } from '@/lib/admin/format';
import { listAdminProducts } from '@/lib/services/products-admin';

export default async function ProductsPage() {
  const products = await listAdminProducts();
  return (
    <>
      <div className="page-head"><h1>Products</h1><Link className="btn primary" href="/admin/products/new">+ New product</Link></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th></th><th>Name</th><th>Category</th><th className="num">Price</th><th className="num">Old price</th><th className="num">Stock</th><th>Status</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className={p.active ? undefined : 'inactive'}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <td>{p.image && <img className="thumb" src={p.image} alt="" />}</td>
                <td><Link href={`/admin/products/${p.id}`}>{p.name}</Link><br /><span className="muted">/{p.slug}</span></td>
                <td>{p.categoryName ?? '—'}</td>
                <td className="num">{tk(p.sellingPrice)}</td><td className="num">{p.compareAtPrice ? tk(p.compareAtPrice) : '—'}</td>
                <td className="num">{p.stockQty}{p.stockQty <= p.lowStockThreshold && <> <span className="badge low">low</span></>}</td>
                <td>{p.active ? 'Active' : 'Hidden'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
