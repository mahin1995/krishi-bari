'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { checkCoupon, placeOrder } from '@/app/actions/checkout';
import { bnNumber, money } from '@/lib/format';
import { deliveryChargeFor, MAX_QUANTITY } from '@/lib/schemas';
import { subtotal, useCart, type CartLines } from './CartProvider';
import { Icon } from './Icon';

const TITLES = {
  closed: 'আপনার কার্ট',
  cart: 'আপনার কার্ট',
  checkout: 'অর্ডারের ঠিকানা',
  done: 'অর্ডার গ্রহণ করা হয়েছে',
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
      <div className="drawer-body">
        {view.kind === 'cart' && <CartView />}
        {view.kind === 'checkout' && <CheckoutView directItems={view.directItems} />}
        {view.kind === 'done' && <DoneView orderId={view.orderId} items={view.items} total={view.total} />}
      </div>
    </dialog>
  );
}

function CartView() {
  const { cart, productMap, setQuantity, setView } = useCart();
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
          const product = productMap.get(id);
          if (!product) return null;
          return (
            <article className="cart-line" key={id}>
              <Image src={product.images[0]} alt="" width={68} height={58} />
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
      <div className="total-line"><span>পণ্যের মোট</span><strong>{money(subtotal(cart, productMap))}</strong></div>
      <p className="pack">ডেলিভারি চার্জ চেকআউটে যোগ হবে।</p>
      <button className="button primary cart-wide" type="button" onClick={() => setView({ kind: 'checkout', directItems: null })}>
        অর্ডার করতে ঠিকানা দিন <Icon name="left" />
      </button>
    </>
  );
}

function OrderSummary({ items }: { items: CartLines }) {
  const { productMap } = useCart();
  return (
    <ul className="checkout-items" aria-label="অর্ডারের পণ্য">
      {Object.entries(items).map(([id, count]) => {
        const product = productMap.get(id);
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
  const { cart, productMap, zones, setView, clearCart } = useCart();
  const [zoneId, setZoneId] = useState<number | undefined>(zones[0]?.id);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const items = directItems ?? cart;
  const itemTotal = subtotal(items, productMap);
  const zone = zones.find((z) => z.id === zoneId);
  const fee = zone ? deliveryChargeFor(zone, itemTotal) : 0;
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<{ code: string; discount: number; forTotal: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [checking, startChecking] = useTransition();
  // A code saved from the offer pop-up is filled in for the customer.
  useEffect(() => {
    const saved = window.localStorage.getItem('kb-coupon');
    if (saved) setCouponInput(saved);
  }, []);
  const discount = coupon && coupon.forTotal === itemTotal ? coupon.discount : 0;

  const applyCoupon = () => {
    const code = couponInput.trim();
    if (!code) return;
    setCouponMsg(null);
    startChecking(async () => {
      const result = await checkCoupon(code, itemTotal);
      if (result.ok) {
        setCoupon({ code: result.code, discount: result.discount, forTotal: itemTotal });
        setCouponMsg(`কুপন ${result.code} যোগ হয়েছে: ${money(result.discount)} ছাড়`);
      } else {
        setCoupon(null);
        setCouponMsg(result.error);
      }
    });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await placeOrder({
        name: String(form.get('name') ?? ''),
        phone: String(form.get('phone') ?? ''),
        address: String(form.get('address') ?? ''),
        zoneId: zoneId ?? 0,
        items: Object.entries(items).map(([slug, qty]) => ({ slug, qty })),
        coupon: discount > 0 && coupon ? coupon.code : undefined,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (!directItems) clearCart();
      if (discount > 0) window.localStorage.removeItem('kb-coupon');
      setView({ kind: 'done', orderId: result.orderId, items, total: result.total });
    });
  };

  return (
    <form className="checkout" onSubmit={onSubmit}>
      <OrderSummary items={items} />
      <label>আপনার নাম<input name="name" type="text" autoComplete="name" required maxLength={100} /></label>
      <label>
        মোবাইল নম্বর
        <input
          name="phone" type="tel" inputMode="tel" autoComplete="tel" required
          pattern="(?:[+]?88)?[০0][১1][০-৯0-9]{9}"
          title="০১ দিয়ে শুরু ১১ সংখ্যার মোবাইল নম্বর দিন"
          placeholder="০১XXXXXXXXX"
        />
      </label>
      <label>পুরো ঠিকানা<textarea name="address" autoComplete="street-address" required minLength={5} maxLength={400} placeholder="বাসা, রাস্তা, এলাকা ও জেলা" /></label>
      <label>
        ডেলিভারি এলাকা
        <select name="zone" value={zoneId ?? ''} onChange={(event) => setZoneId(Number(event.target.value))} required>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select>
      </label>
      <div className="coupon-row">
        <label>
          কুপন কোড (থাকলে)
          <input
            name="coupon" type="text" autoComplete="off" autoCapitalize="characters" maxLength={40} placeholder="যেমন EID10"
            value={couponInput}
            onChange={(event) => { setCouponInput(event.target.value); if (coupon) { setCoupon(null); setCouponMsg(null); } }}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applyCoupon(); } }}
          />
        </label>
        <button className="button" type="button" onClick={applyCoupon} disabled={checking || !couponInput.trim()}>{checking ? 'দেখা হচ্ছে…' : 'প্রয়োগ করুন'}</button>
      </div>
      {couponMsg && <p className={discount > 0 ? 'coupon-ok' : 'form-error'} role="status">{couponMsg}</p>}
      <div aria-live="polite">
        <div className="total-line"><span>পণ্যের মোট</span><strong>{money(itemTotal)}</strong></div>
        {discount > 0 && <div className="total-line coupon-line"><span>কুপন ছাড় ({coupon?.code})</span><strong>− {money(discount)}</strong></div>}
        <div className="total-line"><span>ডেলিভারি চার্জ</span><strong>{fee === 0 && zone ? 'ফ্রি' : money(fee)}</strong></div>
        <div className="total-line cart-total"><span>ডেলিভারিসহ মোট</span><strong>{money(itemTotal - discount + fee)}</strong></div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button primary" type="submit" disabled={pending}>{pending ? 'অর্ডার পাঠানো হচ্ছে…' : 'অর্ডার নিশ্চিত করুন'}</button>
      {directItems
        ? <button className="text-button" type="button" onClick={() => setView({ kind: 'closed' })}>পণ্য দেখা চালিয়ে যান</button>
        : <button className="text-button" type="button" onClick={() => setView({ kind: 'cart' })}>কার্টে ফিরুন</button>}
    </form>
  );
}

function DoneView({ orderId, items, total }: { orderId: number; items: CartLines; total: number }) {
  const { setView } = useCart();
  return (
    <>
      <p className="checkout-note">অর্ডার নম্বর #{bnNumber(orderId)}। শিগগিরই ফোন করে অর্ডার নিশ্চিত করা হবে।</p>
      <OrderSummary items={items} />
      <div className="total-line cart-total"><span>ডেলিভারিসহ মোট</span><strong>{money(total)}</strong></div>
      <button className="button primary cart-wide" type="button" autoFocus onClick={() => setView({ kind: 'closed' })}>
        পণ্য দেখা চালিয়ে যান
      </button>
    </>
  );
}
