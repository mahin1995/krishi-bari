const moneyFmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const tk = (n: number) => `৳ ${moneyFmt.format(n)}`;
export const pct = (n: number | null) => (n === null ? '—' : `${n.toFixed(1)}%`);
export const dateTime = (d: Date | null) =>
  d ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(d) : '—';
