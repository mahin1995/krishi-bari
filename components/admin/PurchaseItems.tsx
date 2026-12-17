'use client';

import { useState } from 'react';

interface Option { id: number; name: string; avgCostPrice: number; stockQty?: number; sellingPrice?: number }

/**
 * Repeating product / qty / price rows. Used for purchases (buying price) and
 * wholesale sales (selling price, shows stock and cost so a loss is visible).
 */
export function PurchaseItems({ products, mode = 'purchase' }: { products: Option[]; mode?: 'purchase' | 'sale' }) {
  const [rows, setRows] = useState([0]);
  const [next, setNext] = useState(1);
  const sale = mode === 'sale';
  return (
    <fieldset className="purchase-items">
      <legend>{sale ? 'যা বিক্রি করছেন' : 'যা কিনেছেন'}</legend>
      {rows.map((key, index) => (
        <div className="row" key={key}>
          <label>পণ্য
            <select name="productId" required defaultValue="">
              <option value="" disabled>বেছে নিন…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {sale ? `${p.name} (স্টক ${p.stockQty ?? 0}, খরচ ৳${p.avgCostPrice})` : `${p.name} (এখন গড় ৳${p.avgCostPrice})`}
                </option>
              ))}
            </select>
          </label>
          <label>পরিমাণ<input name="qty" type="number" min={1} step={1} required /></label>
          <label>{sale ? 'প্রতিটির বিক্রয় দাম (৳)' : 'প্রতিটির কেনা দাম (৳)'}<input name={sale ? 'price' : 'buyingPrice'} type="number" min={0} step="0.01" required /></label>
          <button className="btn ghost" type="button" disabled={rows.length === 1} aria-label={`${index + 1} নম্বর সারি সরান`}
            onClick={() => setRows((r) => r.filter((k) => k !== key))}>✕</button>
        </div>
      ))}
      <button className="btn ghost" type="button" onClick={() => { setRows((r) => [...r, next]); setNext((n) => n + 1); }}>+ আরেকটি পণ্য</button>
    </fieldset>
  );
}
