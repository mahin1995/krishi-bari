const moneyFmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const tk = (n: number) => `৳ ${moneyFmt.format(n)}`;
export const pct = (n: number | null) => (n === null ? '—' : `${n.toFixed(1)}%`);
export const dateTime = (d: Date | null) =>
  d ? new Intl.DateTimeFormat('bn-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka', numberingSystem: 'latn' }).format(d) : '—';
/** "2026-12" or "2026-12-01" -> "ডিসেম্বর 2026" */
export const monthLabel = (month: string) =>
  new Intl.DateTimeFormat('bn-BD', { month: 'long', year: 'numeric', timeZone: 'UTC', numberingSystem: 'latn' }).format(new Date(`${month.slice(0, 7)}-01T00:00:00Z`));
