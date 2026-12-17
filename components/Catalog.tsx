'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState, type CSSProperties } from 'react';
import { categoryStyle } from '@/lib/category-style';
import { bnNumber, productPath } from '@/lib/format';
import type { StoreCategory, StoreProduct } from '@/lib/schemas';
import { useCart } from './CartProvider';
import { Icon } from './Icon';
import { Price } from './Price';

type SortOrder = 'featured' | 'low' | 'high';

const normalize = (text: string) => text.normalize().toLocaleLowerCase();

interface Props {
  products: readonly StoreProduct[];
  categories: readonly StoreCategory[];
}

/** Category picker + searchable product grid (the two sections are adjacent on the home page). */
export function Catalog({ products, categories }: Props) {
  const { addProduct, orderNow } = useCart();
  const [category, setCategory] = useState<string>('all');
  const searchIndex = useMemo(
    () => new Map(products.map((p) => [p.slug, normalize([p.name, p.keywords, p.pack, p.categoryName].join(' '))])),
    [products],
  );
  const categoryOptions = useMemo(() => [{ slug: 'all', name: 'সব পণ্য' }, ...categories], [categories]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOrder>('featured');

  const filtered = useMemo(() => {
    const terms = normalize(query.trim()).split(/\s+/);
    const list = products.filter((p) =>
      (category === 'all' || category === p.category) && terms.every((term) => searchIndex.get(p.slug)!.includes(term)));
    if (sort === 'low') return [...list].sort((a, b) => a.price - b.price);
    if (sort === 'high') return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [products, searchIndex, category, query, sort]);

  const isFiltered = category !== 'all' || query.trim() !== '' || sort !== 'featured';

  const pickCategory = (id: string) => {
    setCategory(id);
    setQuery('');
    document.getElementById('products')?.scrollIntoView();
  };

  const resetFilters = () => {
    setCategory('all');
    setQuery('');
    setSort('featured');
  };

  return (
    <>
      <section className="shell category-section" id="categories" aria-labelledby="category-heading">
        <div className="section-intro">
          <div className="eyebrow"><span></span> পণ্যের বিভাগ</div>
          <h2 id="category-heading">কী খুঁজছেন?</h2>
        </div>
        <div className="category-list">
          {categoryOptions.map((c) => {
            const style = categoryStyle(c.slug);
            return (
              <button
                key={c.slug}
                className="category-button"
                type="button"
                style={{ '--category-color': style.color } as CSSProperties}
                aria-pressed={category === c.slug}
                onClick={() => pickCategory(c.slug)}
              >
                <span className="category-icon"><Icon name={style.icon} /></span>{c.name}
              </button>
            );
          })}
        </div>
      </section>

      <section className="products-section" id="products" aria-labelledby="products-heading">
        <div className="shell">
          <div className="catalog-head">
            <div className="section-intro">
              <div className="eyebrow"><span></span> কৃষি বাড়ির সংগ্রহ</div>
              <h2 id="products-heading">আমাদের পণ্য</h2>
              <p>মাশরুম ও সরিষার তেল থেকে শুরু করে রান্নাঘরের নিত্যপ্রয়োজনীয় উপকরণ।</p>
            </div>
            <div className="catalog-controls">
              <label className="search-field">
                <Icon name="search" />
                <input id="product-search" type="search" placeholder="পণ্য খুঁজুন" aria-label="পণ্য খুঁজুন" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <select aria-label="পণ্য সাজান" value={sort} onChange={(e) => setSort(e.target.value as SortOrder)}>
                <option value="featured">বাছাই করা পণ্য</option>
                <option value="low">দাম কম থেকে বেশি</option>
                <option value="high">দাম বেশি থেকে কম</option>
              </select>
            </div>
          </div>
          <div className="catalog-status">
            <span aria-live="polite">{bnNumber(filtered.length)}টি পণ্য</span>
            <button className="text-button" type="button" hidden={!isFiltered} onClick={resetFilters}>ফিল্টার মুছুন</button>
          </div>
          <div className="product-grid">
            {filtered.length === 0 && <p className="empty">কোনো পণ্য পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজে দেখুন।</p>}
            {filtered.map((product) => (
              <article className="product" key={product.slug}>
                <Link className="product-image" href={productPath(product.slug)} aria-label={`${product.name} বিস্তারিত দেখুন`}>
                  <Image src={product.images[0]} alt="" width={1200} height={900} sizes="(max-width: 700px) 50vw, 300px" />
                  {product.badge && <span className="tag">{product.badge}</span>}
                </Link>
                <div className="product-info">
                  <h3><Link className="product-name" href={productPath(product.slug)}>{product.name}</Link></h3>
                  <p className="pack">{product.pack}</p>
                  <div className="product-bottom">
                    <Price price={product.price} compareAtPrice={product.compareAtPrice} />
                  </div>
                  <div className="product-actions">
                    <button type="button" className="button primary" aria-label={`${product.name} এখনই অর্ডার করুন`} onClick={() => orderNow(product.slug)}>এখনই অর্ডার</button>
                    <button type="button" className="button secondary add-button" aria-label={`${product.name} কার্টে যোগ করুন`} title="কার্টে যোগ করুন" onClick={() => addProduct(product.slug)}>
                      <Icon name="bag" /><span className="add-label">কার্টে যোগ</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
