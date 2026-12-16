import Link from 'next/link';
import { notFound } from 'next/navigation';
import { imageAction, setProductActiveAction, updateProductAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { tk } from '@/lib/admin/format';
import { listCategories } from '@/lib/services/catalog-admin';
import { getAdminProduct } from '@/lib/services/products-admin';
import { ProductFields } from '../ProductFields';

export default async function EditProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const [product, categories] = await Promise.all([getAdminProduct(Number((await params).id)), listCategories()]);
  if (!product) notFound();
  const { created } = await searchParams;

  return (
    <>
      <div className="page-head">
        <h1>{product.name}</h1>
        <div className="form-actions" style={{ margin: 0 }}>
          {product.active && <Link className="btn" href={`/products/${product.slug}`} target="_blank">View in shop ↗</Link>}
          <ActionForm action={setProductActiveAction} confirm={product.active ? 'Hide this product from the shop?' : undefined}>
            <input type="hidden" name="id" value={product.id} />
            <input type="hidden" name="active" value={String(!product.active)} />
            <SubmitButton className={product.active ? 'btn danger' : 'btn'}>{product.active ? 'Deactivate' : 'Activate'}</SubmitButton>
          </ActionForm>
        </div>
      </div>
      {created && <p className="form-msg ok">Product created.</p>}
      <p className="muted">Stock {product.stockQty} · Avg cost {tk(product.avgCostPrice)} — change these through <Link href="/admin/purchases">Purchases</Link> or <Link href="/admin/inventory">Inventory</Link>.</p>

      <section className="card">
        <h2>Images</h2>
        {product.images.length === 0 && <p className="muted">No images yet.</p>}
        <div className="images">
          {product.images.map((img) => (
            <figure key={img.id} className={img.isPrimary ? 'primary' : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt="" />
              <ActionForm action={imageAction} className="inline-form">
                <input type="hidden" name="productId" value={product.id} />
                <input type="hidden" name="imageId" value={img.id} />
                {img.isPrimary ? <span className="badge">Main</span> : <SubmitButton className="btn small" name="op" value="primary">Make main</SubmitButton>}
                <SubmitButton className="btn small danger" name="op" value="delete">Delete</SubmitButton>
              </ActionForm>
            </figure>
          ))}
        </div>
      </section>

      <ActionForm action={updateProductAction} className="card">
        <input type="hidden" name="id" value={product.id} />
        <ProductFields values={product} categories={categories} />
        <div className="form-actions"><SubmitButton>Save product</SubmitButton></div>
      </ActionForm>
    </>
  );
}
