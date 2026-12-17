'use client';

/* eslint-disable @next/next/no-img-element -- admin-uploaded image of unknown size */
import { useEffect, useRef, useState } from 'react';
import type { StorePromo } from '@/lib/services/promos';
import { Icon } from './Icon';

const SEEN_KEY = 'kb-promo-seen';
const HIDE_FOR_MS = 24 * 60 * 60 * 1000;

/**
 * The current offer, shown once per visitor: after it is closed it stays hidden
 * for a day, or until the offer is edited (the version changes).
 */
export function PromoPopup({ promo }: { promo: StorePromo | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!promo) return;
    let seen: { version?: string; at?: number } = {};
    try { seen = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? '{}'); } catch { /* ignore */ }
    if (seen.version === promo.version && Date.now() - (seen.at ?? 0) < HIDE_FOR_MS) return;
    const timer = window.setTimeout(() => {
      // Do not cover a cart / dialog the visitor already opened.
      if (!document.querySelector('dialog[open]')) ref.current?.showModal();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [promo]);

  if (!promo) return null;

  const close = () => {
    ref.current?.close();
  };
  const remember = () => window.localStorage.setItem(SEEN_KEY, JSON.stringify({ version: promo.version, at: Date.now() }));
  const copy = async () => {
    if (!promo.couponCode) return;
    window.localStorage.setItem('kb-coupon', promo.couponCode);
    try { await navigator.clipboard.writeText(promo.couponCode); } catch { /* clipboard may be blocked; the code is still saved for checkout */ }
    setCopied(true);
  };

  return (
    <dialog ref={ref} className="promo-dialog" aria-labelledby="promo-title" onClose={remember}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <button className="icon-button promo-close" type="button" aria-label="অফার বন্ধ করুন" onClick={close}><Icon name="close" /></button>
      {promo.imageUrl && <img className="promo-image" src={promo.imageUrl} alt="" />}
      <div className="promo-body">
        <span className="eyebrow">বিশেষ অফার</span>
        <h2 id="promo-title">{promo.title}</h2>
        {promo.body && <p>{promo.body}</p>}
        {promo.couponCode && (
          <div className="promo-coupon">
            <span>কুপন কোড</span>
            <strong>{promo.couponCode}</strong>
            <button className="button" type="button" onClick={copy}>{copied ? 'কপি হয়েছে ✓' : 'কপি করুন'}</button>
          </div>
        )}
        {promo.couponCode && copied && <p className="promo-hint">অর্ডার করার সময় কোডটি নিজে থেকেই বসে যাবে।</p>}
        <div className="promo-actions">
          {promo.buttonText && promo.buttonLink
            ? <a className="button primary" href={promo.buttonLink} onClick={close}>{promo.buttonText}</a>
            : <button className="button primary" type="button" onClick={() => { void copy(); close(); }}>কেনাকাটা শুরু করুন</button>}
        </div>
      </div>
    </dialog>
  );
}
