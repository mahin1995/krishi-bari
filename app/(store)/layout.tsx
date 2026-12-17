import { CartProvider } from '@/components/CartProvider';
import { PromoPopup } from '@/components/PromoPopup';
import { Icon } from '@/components/Icon';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { getDeliveryZones, getProducts } from '@/lib/products';
import { getActivePromo } from '@/lib/services/promos';

// Storefront pages are static and refreshed at most every 5 minutes;
// admin edits revalidate them immediately (see lib/revalidate.ts).
export const revalidate = 300;

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [products, zones, promo] = await Promise.all([getProducts(), getDeliveryZones(), getActivePromo()]);
  return (
    <CartProvider products={products} zones={zones}>
      <div className="notice"><Icon name="leaf" /> দেশি কৃষিপণ্যের অনলাইন বাজার <span>·</span> প্রিভিউ সংস্করণ</div>
      <SiteHeader />
      {children}
      <SiteFooter />
      <PromoPopup promo={promo} />
    </CartProvider>
  );
}
