'use client';

import { useState } from 'react';

/** Product picker that pre-fills the estimated unit cost (last closed month's actual, else the current average). */
export function ProductionEntryFields({ products }: { products: { id: number; name: string; suggested: number }[] }) {
  const [unitCost, setUnitCost] = useState('');
  return (
    <>
      <label>পণ্য
        <select name="productId" required defaultValue="" onChange={(e) => {
          const p = products.find((x) => String(x.id) === e.target.value);
          setUnitCost(p ? String(p.suggested) : '');
        }}>
          <option value="" disabled>বেছে নিন…</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label>পরিমাণ (কত ইউনিট তৈরি হলো)<input name="qty" type="number" min={1} step={1} required /></label>
      <label title="মাস বন্ধ করলে আসল খরচ হিসাব হবে; পার্থক্যটা ওই মাসের হিসাবে সমন্বয় হবে">
        আনুমানিক খরচ / ইউনিট (৳)
        <input name="unitCost" type="number" min={0} step="0.01" required value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
      </label>
    </>
  );
}
