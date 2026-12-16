'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { bnNumber } from '@/lib/format';
import { useCart } from './CartProvider';
import { Icon } from './Icon';

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { itemCount, openCart } = useCart();
  const isHome = pathname === '/';
  const countLabel = bnNumber(itemCount);

  const onSearch = () => {
    if (!isHome) {
      router.push('/#products');
      return;
    }
    document.getElementById('products')?.scrollIntoView();
    document.getElementById('product-search')?.focus({ preventScroll: true });
  };

  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Link className="brand brand-frame" href="/" aria-label="কৃষি বাড়ি, প্রচ্ছদ">
          <Image className="brand-mark" src="/assets/krishi-bari-logo.webp" alt="" width={63} height={80} priority />
        </Link>
        <nav aria-label="মূল মেনু">
          <Link className={isHome ? 'nav-active' : undefined} href="/">প্রচ্ছদ</Link>
          <Link href="/#products">সকল পণ্য</Link>
          <Link href="/#categories">ক্যাটাগরি</Link>
          <Link href="/#video">ভিডিও</Link>
          <Link href="/#about">আমাদের কথা</Link>
        </nav>
        <div className="header-actions">
          <button className="icon-button" type="button" aria-label="পণ্য খুঁজুন" title="পণ্য খুঁজুন" onClick={onSearch}>
            <Icon name="search" />
          </button>
          <button className="cart-button" type="button" aria-label={`কার্ট, ${countLabel}টি পণ্য`} onClick={openCart}>
            <Icon name="bag" />
            <span className="cart-label">কার্ট</span>
            <span className="cart-count">{countLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
