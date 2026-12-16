import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductDetail } from '@/components/ProductDetail';
import { getProductBySlug, getProducts } from '@/lib/products';

type Props = { params: Promise<{ slug: string }> };

export const revalidate = 300;

// Known products are pre-rendered at build time; products added later in the
// admin panel are rendered on first visit and then cached.
export async function generateStaticParams() {
  return (await getProducts()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await getProductBySlug((await params).slug);
  if (!product) return {};
  return {
    title: product.name,
    description: product.description,
    openGraph: { title: product.name, description: product.description, images: product.images.slice(0, 1) },
  };
}

export default async function ProductPage({ params }: Props) {
  const product = await getProductBySlug((await params).slug);
  if (!product) notFound();
  return (
    <main className="shell product-page">
      <Link className="product-back" href="/#products">← সব পণ্য</Link>
      <ProductDetail key={product.slug} product={product} />
    </main>
  );
}
