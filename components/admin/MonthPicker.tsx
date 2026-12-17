import { monthLabel } from '@/lib/admin/format';

/** GET form that switches the page's ?month=YYYY-MM. Keeps other params via hidden inputs. */
export function MonthPicker({ month, extra = {} }: { month: string; extra?: Record<string, string | undefined> }) {
  return (
    <form className="toolbar" method="get">
      {Object.entries(extra).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <label>মাস <input type="month" name="month" defaultValue={month} required /></label>
      <button className="btn" type="submit">দেখুন</button>
      <strong>{monthLabel(month)}</strong>
    </form>
  );
}

/** Banner for a closed month. */
export function ClosedMonthNote({ closed }: { closed: boolean }) {
  if (!closed) return null;
  return <p className="form-msg error">🔒 এই মাসটি বন্ধ করা আছে। নতুন এন্ট্রি দেওয়া বা মুছে ফেলা যাবে না। মালিক &quot;মাস বন্ধ&quot; পাতা থেকে আবার খুলতে পারেন।</p>;
}
