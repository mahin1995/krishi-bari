import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductDetail } from '@/components/ProductDetail';
import { imagePath } from '@/lib/format';
import { getProduct, products } from '@/lib/products';

type Props = { params: Promise<{ id: string }> };

// Every product page is pre-rendered at build time (SSG); unknown ids return 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return products.map(({ id }) => ({ id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = getProduct((await params).id);
  if (!product) return {};
  return {
    title: product.name,
    description: product.description,
    openGraph: { title: product.name, description: product.description, images: [imagePath(product.id)] },
  };
}

export default async function ProductPage({ params }: Props) {
  const product = getProduct((await params).id);
  if (!product) notFound();
  return (
    <main className="shell product-page">
      <Link className="product-back" href="/#products">← সব পণ্য</Link>
      <ProductDetail key={product.id} product={product} />
    </main>
  );
}
