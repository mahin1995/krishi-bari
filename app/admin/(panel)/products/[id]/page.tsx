import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { notFound } from 'next/navigation';
import { imageAction, setProductActiveAction, updateProductAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listCategories } from '@/lib/services/catalog-admin';
import { getAdminProduct } from '@/lib/services/products-admin';
import { ProductFields } from '../ProductFields';

export default async function EditProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requireRole(MANAGEMENT);
  const [product, categories] = await Promise.all([getAdminProduct(Number((await params).id)), listCategories()]);
  if (!product) notFound();
  const { created } = await searchParams;

  return (
    <>
      <PageHeader icon="products" title={product.name} subtitle={<Link href="/admin/products">← সব পণ্য</Link>}>
        <div className="form-actions" style={{ margin: 0 }}>
          {product.active && <Link className="btn" href={`/products/${product.slug}`} target="_blank">দোকানে দেখুন ↗</Link>}
          <ActionForm action={setProductActiveAction} confirm={product.active ? 'পণ্যটি দোকান থেকে লুকাবেন?' : undefined}>
            <input type="hidden" name="id" value={product.id} />
            <input type="hidden" name="active" value={String(!product.active)} />
            <SubmitButton className={product.active ? 'btn danger' : 'btn'}>{product.active ? 'বন্ধ করুন' : 'চালু করুন'}</SubmitButton>
          </ActionForm>
        </div>
      </PageHeader>
      {created && <p className="form-msg ok">পণ্য তৈরি হয়েছে।</p>}
      <p className="muted">স্টক {product.stockQty} · গড় ক্রয়মূল্য {tk(product.avgCostPrice)} — এগুলো বদলায় <Link href="/admin/purchases">ক্রয়</Link>, <Link href="/admin/production">উৎপাদন</Link> বা <Link href={`/admin/inventory/${product.id}`}>স্টক</Link> পাতা থেকে।</p>

      <section className="card">
        <h2>ছবি</h2>
        {product.images.length === 0 && <p className="muted">এখনো কোনো ছবি নেই।</p>}
        <div className="images">
          {product.images.map((img) => (
            <figure key={img.id} className={img.isPrimary ? 'primary' : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt="" />
              <ActionForm action={imageAction} className="inline-form">
                <input type="hidden" name="productId" value={product.id} />
                <input type="hidden" name="imageId" value={img.id} />
                {img.isPrimary ? <span className="badge">প্রধান</span> : <SubmitButton className="btn small" name="op" value="primary">প্রধান করুন</SubmitButton>}
                <SubmitButton className="btn small danger" name="op" value="delete">মুছুন</SubmitButton>
              </ActionForm>
            </figure>
          ))}
        </div>
      </section>

      <ActionForm action={updateProductAction} className="card">
        <input type="hidden" name="id" value={product.id} />
        <ProductFields values={product} categories={categories} imageCount={product.images.length} />
        <div className="form-actions"><SubmitButton>সংরক্ষণ করুন</SubmitButton></div>
      </ActionForm>
    </>
  );
}
