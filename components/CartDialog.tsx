'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { bnNumber, imagePath, money } from '@/lib/format';
import { getProduct, MAX_QUANTITY, shippingFees, type DeliveryZone } from '@/lib/products';
import { subtotal, useCart, type CartLines } from './CartProvider';
import { Icon } from './Icon';

const TITLES = {
  closed: 'আপনার কার্ট',
  cart: 'আপনার কার্ট',
  checkout: 'অর্ডারের ঠিকানা',
  done: 'ডেমো অর্ডার সম্পন্ন',
} as const;

export function CartDialog() {
  const { view, setView } = useCart();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Sync React state with the native <dialog> (keeps focus trapping and Esc handling).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (view.kind === 'closed') {
      if (dialog.open) dialog.close();
    } else if (!dialog.open) {
      dialog.showModal();
    }
  }, [view.kind]);

  useEffect(() => {
    if (view.kind === 'checkout') closeRef.current?.focus();
  }, [view]);

  const close = () => setView({ kind: 'closed' });

  return (
    <dialog
      ref={dialogRef}
      className="cart-dialog"
      aria-labelledby="cart-title"
      onClose={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="drawer-header">
        <div>
          <span className="eyebrow">কৃষি বাড়ি</span>
          <h2 id="cart-title">{TITLES[view.kind]}</h2>
        </div>
        <button ref={closeRef} className="icon-button" type="button" aria-label="কার্ট বন্ধ করুন" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <div>
        {view.kind === 'cart' && <CartView />}
        {view.kind === 'checkout' && <CheckoutView directItems={view.directItems} />}
        {view.kind === 'done' && <DoneView items={view.items} total={view.total} />}
      </div>
    </dialog>
  );
}

function CartView() {
  const { cart, setQuantity, setView } = useCart();
  const lines = Object.entries(cart);

  if (lines.length === 0) {
    return (
      <>
        <p className="empty">আপনার কার্ট খালি।</p>
        <Link className="button primary cart-wide" href="/#products" onClick={() => setView({ kind: 'closed' })}>পণ্য দেখুন</Link>
      </>
    );
  }

  return (
    <>
      <div className="cart-lines">
        {lines.map(([id, count]) => {
          const product = getProduct(id);
          if (!product) return null;
          return (
            <article className="cart-line" key={id}>
              <Image src={imagePath(id)} alt="" width={68} height={58} />
              <div>
                <strong>{product.name}</strong>
                <p className="pack">{product.pack}</p>
                <div className="quantity">
                  <button type="button" aria-label={`${product.name} কমান`} onClick={() => setQuantity(id, count - 1)}>−</button>
                  <span>{bnNumber(count)}</span>
                  <button type="button" aria-label={`${product.name} বাড়ান`} disabled={count >= MAX_QUANTITY} onClick={() => setQuantity(id, count + 1)}>+</button>
                </div>
                <button className="text-button" type="button" onClick={() => setQuantity(id, 0)}>সরান</button>
              </div>
              <span className="price">{money(product.price * count)}</span>
            </article>
          );
        })}
      </div>
      <div className="total-line"><span>পণ্যের মোট</span><strong>{money(subtotal(cart))}</strong></div>
      <p className="pack">ডেলিভারি চার্জ চেকআউটে যোগ হবে।</p>
      <button className="button primary cart-wide" type="button" onClick={() => setView({ kind: 'checkout', directItems: null })}>
        অর্ডার করতে ঠিকানা দিন <Icon name="left" />
      </button>
    </>
  );
}

function OrderSummary({ items }: { items: CartLines }) {
  return (
    <ul className="checkout-items" aria-label="অর্ডারের পণ্য">
      {Object.entries(items).map(([id, count]) => {
        const product = getProduct(id);
        if (!product) return null;
        return (
          <li key={id}>
            <span>{product.name} · {bnNumber(count)} প্যাক</span>
            <strong>{money(product.price * count)}</strong>
          </li>
        );
      })}
    </ul>
  );
}

function CheckoutView({ directItems }: { directItems: CartLines | null }) {
  const { cart, setView } = useCart();
  const [zone, setZone] = useState<DeliveryZone>('dhaka');
  const items = directItems ?? cart;
  const itemTotal = subtotal(items);
  const fee = shippingFees[zone];

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Demo only: nothing is sent anywhere yet. A real order API would be called here.
    setView({ kind: 'done', items, total: itemTotal + fee });
  };

  return (
    <form className="checkout" onSubmit={onSubmit}>
      <p className="checkout-note">ডেমো অর্ডার। ফর্মটি পরীক্ষা করতে নমুনা তথ্য দিন।</p>
      <OrderSummary items={items} />
      <label>আপনার নাম<input name="name" type="text" autoComplete="name" required maxLength={100} /></label>
      <label>
        মোবাইল নম্বর
        <input
          name="phone" type="tel" inputMode="tel" autoComplete="tel" required
          pattern="(?:[+]88)?[০0][১1][০-৯0-9]{9}"
          title="০১ দিয়ে শুরু ১১ সংখ্যার মোবাইল নম্বর দিন"
          placeholder="০১XXXXXXXXX"
        />
      </label>
      <label>পুরো ঠিকানা<textarea name="address" autoComplete="street-address" required maxLength={400} placeholder="বাসা, রাস্তা, এলাকা ও জেলা" /></label>
      <label>
        ডেলিভারি এলাকা
        <select name="zone" value={zone} onChange={(event) => setZone(event.target.value as DeliveryZone)}>
          <option value="dhaka">ঢাকা শহর</option>
          <option value="outside">ঢাকার বাইরে</option>
        </select>
      </label>
      <div aria-live="polite">
        <div className="total-line"><span>পণ্যের মোট</span><strong>{money(itemTotal)}</strong></div>
        <div className="total-line"><span>ডেলিভারি চার্জ</span><strong>{money(fee)}</strong></div>
        <div className="total-line cart-total"><span>ডেলিভারিসহ মোট</span><strong>{money(itemTotal + fee)}</strong></div>
      </div>
      <button className="button primary" type="submit">ডেমো অর্ডার সম্পন্ন করুন</button>
      {directItems
        ? <button className="text-button" type="button" onClick={() => setView({ kind: 'closed' })}>পণ্য দেখা চালিয়ে যান</button>
        : <button className="text-button" type="button" onClick={() => setView({ kind: 'cart' })}>কার্টে ফিরুন</button>}
    </form>
  );
}

function DoneView({ items, total }: { items: CartLines; total: number }) {
  const { setView } = useCart();
  return (
    <>
      <p className="checkout-note">আপনার ডেমো চেকআউট সম্পন্ন হয়েছে।</p>
      <OrderSummary items={items} />
      <div className="total-line cart-total"><span>ডেলিভারিসহ মোট</span><strong>{money(total)}</strong></div>
      <button className="button primary cart-wide" type="button" autoFocus onClick={() => setView({ kind: 'closed' })}>
        পণ্য দেখা চালিয়ে যান
      </button>
    </>
  );
}
