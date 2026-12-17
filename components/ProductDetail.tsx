'use client';

import Image from 'next/image';
import { useRef, useState, type KeyboardEvent } from 'react';
import { bnNumber, money } from '@/lib/format';
import { MAX_QUANTITY, type StoreProduct } from '@/lib/schemas';
import { useCart } from './CartProvider';
import { Icon } from './Icon';
import { Price } from './Price';

export function ProductDetail({ product }: { product: StoreProduct }) {
  const { slug: id, name, pack, price, compareAtPrice, description } = product;
  const { addProduct, orderNow } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [selected, setSelected] = useState(0);
  const previewRef = useRef<HTMLDialogElement>(null);

  const photos = product.images.map((src, index) => ({ src, label: index === 0 ? 'মূল ছবি' : `ছবি ${bnNumber(index + 1)}` }));
  const photo = photos[selected];
  const selectPhoto = (index: number) => setSelected((index + photos.length) % photos.length);
  const changeQuantity = (delta: number) => setQuantity((q) => Math.max(1, Math.min(MAX_QUANTITY, q + delta)));

  const onPreviewKey = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    selectPhoto(selected + (event.key === 'ArrowLeft' ? -1 : 1));
  };

  return (
    <>
      <article className="product-detail">
        <div className="detail-gallery">
          <button className="gallery-stage" type="button" aria-label={`${name} এর ছবি বড় করে দেখুন`} onClick={() => previewRef.current?.showModal()}>
            <Image src={photo.src} alt={`${name} · ${photo.label}`} width={1200} height={900} priority sizes="(max-width: 900px) 100vw, 560px" />
            <span className="gallery-zoom"><Icon name="search" /> বড় করে দেখুন</span>
          </button>
          <div className="gallery-thumbnails" role="group" aria-label="পণ্যের ছবি বেছে নিন" hidden={photos.length < 2}>
            {photos.map(({ src, label }, index) => (
              <button key={src} className="gallery-thumb" type="button" aria-label={`ছবি ${bnNumber(index + 1)} · ${label}`} aria-pressed={index === selected} onClick={() => selectPhoto(index)}>
                <Image src={src} alt="" width={84} height={63} />
              </button>
            ))}
          </div>
        </div>
        <div className="detail-copy">
          <div className="eyebrow"><span></span> পণ্যের বিস্তারিত</div>
          <h1>{name}</h1>
          <p className="detail-pack">{pack} প্রতি প্যাক</p>
          <div className="detail-unit-price"><Price price={price} compareAtPrice={compareAtPrice} /></div>
          <p className="detail-description">{description}</p>
          <div className="detail-quantity">
            <strong>কয়টি প্যাক নেবেন?</strong>
            <div className="quantity">
              <button type="button" aria-label="পরিমাণ কমান" disabled={quantity === 1} onClick={() => changeQuantity(-1)}>−</button>
              <output aria-live="polite">{bnNumber(quantity)}</output>
              <button type="button" aria-label="পরিমাণ বাড়ান" disabled={quantity === MAX_QUANTITY} onClick={() => changeQuantity(1)}>+</button>
            </div>
          </div>
          <div className="detail-price"><span>পণ্যের মোট</span><strong className="price">{money(price * quantity)}</strong></div>
          <div className="detail-actions">
            <button className="button primary" type="button" onClick={() => orderNow(id, quantity)}>এখনই অর্ডার করুন <Icon name="left" /></button>
            <button className="button secondary add-button" type="button" aria-label="কার্টে যোগ করুন" onClick={() => addProduct(id, quantity)}><Icon name="bag" /> কার্টে যোগ</button>
          </div>
          <p className="delivery-note"><Icon name="truck" /> ঠিকানা দেওয়ার সময় ডেলিভারি খরচ দেখানো হবে।</p>
        </div>
      </article>

      <dialog
        ref={previewRef}
        className="photo-preview"
        aria-labelledby="photo-preview-title"
        onKeyDown={onPreviewKey}
        onClick={(event) => {
          if (event.target === event.currentTarget) previewRef.current?.close();
        }}
      >
        <div className="preview-inner">
          <div className="preview-header">
            <h2 id="photo-preview-title">{name}</h2>
            <button className="icon-button" type="button" aria-label="প্রিভিউ বন্ধ করুন" autoFocus onClick={() => previewRef.current?.close()}>
              <Icon name="close" />
            </button>
          </div>
          <Image src={photo.src} alt={`${name} · ${photo.label}`} width={1200} height={900} />
          <div className="preview-controls">
            <button className="button secondary" type="button" disabled={photos.length < 2} onClick={() => selectPhoto(selected - 1)}>← আগের ছবি</button>
            <output aria-live="polite">ছবি {bnNumber(selected + 1)} / {bnNumber(photos.length)}</output>
            <button className="button secondary" type="button" disabled={photos.length < 2} onClick={() => selectPhoto(selected + 1)}>পরের ছবি →</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
