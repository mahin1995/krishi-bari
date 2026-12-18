'use client';

import { useEffect, useRef, useState } from 'react';

type Mode = 'FULL' | 'NONE' | 'PART';

const tk = (n: number) => `৳ ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)}`;

/** Bill total from the form's qty × buyingPrice rows (the same order as PurchaseItems renders them). */
function billTotal(form: HTMLFormElement): number {
  const qtys = [...form.querySelectorAll<HTMLInputElement>('input[name="qty"]')];
  const prices = [...form.querySelectorAll<HTMLInputElement>('input[name="buyingPrice"]')];
  const paisa = qtys.reduce((s, q, i) => s + (Number(q.value) || 0) * Math.round((Number(prices[i]?.value) || 0) * 100), 0);
  return paisa / 100;
}

/**
 * "How much did you pay now?" on the purchase form. Whole bill (default), all on credit,
 * or part; shows what stays owed to the supplier. The server recomputes the total itself.
 */
export function PurchasePaidField() {
  const ref = useRef<HTMLFieldSetElement>(null);
  const [mode, setMode] = useState<Mode>('FULL');
  const [total, setTotal] = useState(0);
  const [paid, setPaid] = useState('');

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const update = () => setTotal(billTotal(form));
    const reset = () => { setMode('FULL'); setPaid(''); setTimeout(update); };
    form.addEventListener('input', update);
    form.addEventListener('reset', reset);
    form.addEventListener('action-success', reset);
    // Rows added or removed by PurchaseItems.
    const observer = new MutationObserver(update);
    observer.observe(form, { childList: true, subtree: true });
    update();
    return () => {
      form.removeEventListener('input', update);
      form.removeEventListener('reset', reset);
      form.removeEventListener('action-success', reset);
      observer.disconnect();
    };
  }, []);

  const paidNow = mode === 'FULL' ? total : mode === 'NONE' ? 0 : Math.min(total, Number(paid) || 0);
  const due = Math.round((total - paidNow) * 100) / 100;

  return (
    <fieldset className="paid-field" ref={ref}>
      <legend>টাকা দেওয়া</legend>
      <div className="seg" role="radiogroup" aria-label="এখন কত টাকা দিলেন">
        {([['FULL', 'পুরোটা দিয়েছি'], ['PART', 'কিছু দিয়েছি'], ['NONE', 'পুরোটা বাকি']] as const).map(([value, label]) => (
          <label key={value} className={mode === value ? 'on' : undefined}>
            <input type="radio" name="paidMode" value={value} checked={mode === value} onChange={() => setMode(value)} />{label}
          </label>
        ))}
      </div>
      {mode === 'PART' && (
        <label className="paid-amount">এখন কত টাকা দিলেন (৳)
          <input name="paidAmount" type="number" min={0} max={total || undefined} step="0.01" required value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0" />
        </label>
      )}
      <p className="paid-summary">
        বিলের মোট <strong>{tk(total)}</strong> · এখন দেওয়া <strong>{tk(paidNow)}</strong>
        {due > 0 ? <> · <span className="due">বাকি থাকবে {tk(due)}</span></> : <> · <span className="clear">বাকি নেই</span></>}
      </p>
    </fieldset>
  );
}
