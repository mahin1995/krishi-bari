import { money } from '@/lib/format';

/** Price only: current price, plus the old price struck through when discounted. */
export function Price({ price, compareAtPrice, className = 'price' }: { price: number; compareAtPrice: number | null; className?: string }) {
  return (
    <span className="price-group">
      <strong className={className}>{money(price)}</strong>
      {compareAtPrice !== null && compareAtPrice > price && (
        <s className="price-old" aria-label={`আগের দাম ${money(compareAtPrice)}`}>{money(compareAtPrice)}</s>
      )}
    </span>
  );
}
