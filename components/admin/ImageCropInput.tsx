'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';
import { MAX_PRODUCT_IMAGES, PRODUCT_IMAGE } from '@/lib/product-image';

interface Cropped { id: number; file: File; url: string }

const { width: OUT_W, height: OUT_H, ratio: RATIO, label: RATIO_LABEL } = PRODUCT_IMAGE;

/**
 * Product photo picker that makes the user crop every photo to the shop's shape
 * before it is sent. Only cropped files reach the form (as `images`), so the
 * server receives JPEGs of exactly OUT_W × OUT_H.
 */
export function ImageCropInput({ max }: { max: number }) {
  const [queue, setQueue] = useState<File[]>([]);
  const [done, setDone] = useState<Cropped[]>([]);
  const [note, setNote] = useState('');
  const hidden = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const doneRef = useRef(done);
  doneRef.current = done;
  const room = Math.max(0, max - done.length - queue.length);

  // Mirror the cropped files into the real form field.
  useEffect(() => {
    if (!hidden.current) return;
    const dt = new DataTransfer();
    done.forEach((c) => dt.items.add(c.file));
    hidden.current.files = dt.files;
  }, [done]);

  // After a successful save the photos are on the server: start empty again.
  useEffect(() => {
    const form = hidden.current?.form;
    if (!form) return;
    const clear = () => {
      doneRef.current.forEach((c) => URL.revokeObjectURL(c.url));
      setDone([]);
      setQueue([]);
    };
    form.addEventListener('action-success', clear);
    form.addEventListener('reset', clear);
    return () => {
      form.removeEventListener('action-success', clear);
      form.removeEventListener('reset', clear);
    };
  }, []);

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    e.target.value = '';
    setNote(picked.length > room ? `সর্বোচ্চ ${max}টি ছবি; প্রথম ${room}টি নেওয়া হলো।` : '');
    if (picked.length) setQueue((q) => [...q, ...picked.slice(0, room)]);
  };

  const onCropped = useCallback((file: File | null) => {
    if (file) {
      const url = URL.createObjectURL(file);
      setDone((d) => [...d, { id: nextId.current++, file, url }]);
    }
    setQueue((q) => q.slice(1));
  }, []);

  const remove = (id: number) => setDone((d) => {
    const gone = d.find((c) => c.id === id);
    if (gone) URL.revokeObjectURL(gone.url);
    return d.filter((c) => c.id !== id);
  });

  return (
    <div className="wide crop-input">
      <span className="crop-label">ছবি যোগ করুন <span className="muted">(প্রতিটি ছবি {RATIO_LABEL} মাপে কেটে নিতে হবে, সর্বোচ্চ {max}টি)</span></span>
      <input ref={hidden} type="file" name="images" multiple hidden tabIndex={-1} aria-hidden="true" />
      {done.length > 0 && (
        <ul className="crop-thumbs">
          {done.map((c, i) => (
            <li key={c.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img src={c.url} alt={`নতুন ছবি ${i + 1}`} />
              <button type="button" className="btn ghost small" onClick={() => remove(c.id)} aria-label={`নতুন ছবি ${i + 1} সরান`}>✕</button>
            </li>
          ))}
        </ul>
      )}
      {max === 0 ? <p className="muted">এই পণ্যে {MAX_PRODUCT_IMAGES}টি ছবি হয়ে গেছে। নতুন দিতে আগে উপরে থেকে কোনো ছবি সরান।</p> : (
        <label className={`btn${room === 0 ? ' disabled' : ''}`} aria-disabled={room === 0}>
          + ছবি বেছে নিন
          <input type="file" accept="image/*" multiple hidden disabled={room === 0} onChange={onPick} />
        </label>
      )}
      {done.length > 0 && <span className="muted"> {done.length}টি নতুন ছবি সংরক্ষণের অপেক্ষায়।</span>}
      {note && <p className="muted">{note}</p>}
      {queue[0] && <CropDialog key={`${queue[0].name}-${queue[0].lastModified}-${queue.length}-${done.length}`} file={queue[0]} left={queue.length - 1} onDone={onCropped} />}
    </div>
  );
}

function CropDialog({ file, left, onDone }: { file: File; left: number; onDone: (file: File | null) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [src] = useState(() => URL.createObjectURL(file));
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [boxW, setBoxW] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: 0, y: 0 }); // in image pixels
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    return () => URL.revokeObjectURL(src);
  }, [src]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBoxW(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Visible part of the image (image pixels) for the current zoom.
  const w = img?.naturalWidth ?? 1, h = img?.naturalHeight ?? 1;
  const viewW = Math.min(w, h * RATIO) / zoom, viewH = viewW / RATIO;
  const clamp = (c: { x: number; y: number }) => ({
    x: Math.min(w - viewW / 2, Math.max(viewW / 2, c.x)),
    y: Math.min(h - viewH / 2, Math.max(viewH / 2, c.y)),
  });
  const pos = clamp(center);
  const scale = boxW / viewW; // screen px per image px

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !scale) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    setCenter(clamp({ x: pos.x - dx / scale, y: pos.y - dy / scale }));
  };
  const endDrag = () => { drag.current = null; };

  const crop = async () => {
    if (!img) return;
    setBusy(true);
    const canvas = document.createElement('canvas');
    canvas.width = OUT_W;
    canvas.height = OUT_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // transparent PNGs get a white background
    ctx.fillRect(0, 0, OUT_W, OUT_H);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, pos.x - viewW / 2, pos.y - viewH / 2, viewW, viewH, 0, 0, OUT_W, OUT_H);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    const base = file.name.replace(/\.[^.]+$/, '') || 'photo';
    onDone(blob ? new File([blob], `${base}.jpg`, { type: 'image/jpeg' }) : null);
  };

  return (
    <dialog ref={dialog} className="crop-dialog" onCancel={(e) => { e.preventDefault(); onDone(null); }} aria-labelledby="crop-title">
      <h2 id="crop-title">ছবি কাটুন ({RATIO_LABEL})</h2>
      <p className="muted">টেনে সরান, নিচের স্লাইডার দিয়ে বড়-ছোট করুন। ফ্রেমের ভিতরের অংশটাই ওয়েবসাইটে দেখাবে।{left > 0 && ` এরপর আরও ${left}টি ছবি।`}</p>
      <div ref={box} className="crop-box" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob being cropped */}
        <img
          src={src} alt="" draggable={false}
          onLoad={(e) => { const el = e.currentTarget; setImg(el); setCenter({ x: el.naturalWidth / 2, y: el.naturalHeight / 2 }); }}
          onError={() => setFailed(true)}
          style={img && scale ? { width: w * scale, height: h * scale, transform: `translate(${-(pos.x - viewW / 2) * scale}px, ${-(pos.y - viewH / 2) * scale}px)` } : { opacity: 0 }}
        />
        {failed && <p className="crop-error">এই ছবিটা খোলা যাচ্ছে না। JPEG বা PNG ছবি দিন।</p>}
      </div>
      <label className="crop-zoom">ছোট
        <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="বড়-ছোট করুন" />
        বড়
      </label>
      {img && viewW < OUT_W / 2 && <p className="muted">⚠️ ছবিটা ছোট, ওয়েবসাইটে ঝাপসা লাগতে পারে।</p>}
      <div className="form-actions">
        <button type="button" className="btn primary" onClick={crop} disabled={!img || busy}>কেটে যোগ করুন</button>
        <button type="button" className="btn ghost" onClick={() => onDone(null)} disabled={busy}>এই ছবি বাদ দিন</button>
      </div>
    </dialog>
  );
}
