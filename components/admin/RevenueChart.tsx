import { tk } from '@/lib/admin/format';

const REVENUE = '#257de0'; // categorical slot 1 (validated default palette)
const PROFIT = '#f47230';  // categorical slot 2

/**
 * Daily revenue vs gross profit as grouped bars on ONE money axis.
 * Server-rendered SVG: native <title> tooltips per bar + a table view.
 */
export function RevenueChart({ data }: { data: { day: string; revenue: number; profit: number }[] }) {
  const W = 900, H = 260, left = 64, right = 12, top = 12, bottom = 28;
  const plotW = W - left - right, plotH = H - top - bottom;
  const max = Math.max(1, ...data.flatMap((d) => [d.revenue, d.profit]));
  const min = Math.min(0, ...data.map((d) => d.profit));
  const step = niceStep((max - min) / 4);
  const yMax = Math.ceil(max / step) * step, yMin = Math.floor(min / step) * step;
  const y = (v: number) => top + ((yMax - v) / (yMax - yMin)) * plotH;
  const band = plotW / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(18, (band - 6) / 2));
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += step) ticks.push(v);
  const labelEvery = Math.ceil(data.length / 12);

  // Rounded 4px data-end, anchored square to the zero baseline.
  const bar = (x: number, v: number) => {
    const y0 = y(0), y1 = y(v), h = Math.abs(y0 - y1);
    if (h < 0.5) return '';
    const r = Math.min(4, h, barW / 2);
    return v >= 0
      ? `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + barW - r}Q${x + barW},${y1} ${x + barW},${y1 + r}V${y0}Z`
      : `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + barW - r}Q${x + barW},${y1} ${x + barW},${y1 - r}V${y0}Z`;
  };

  return (
    <div className="chart">
      <div className="chart-legend" aria-hidden="true">
        <span><i style={{ background: REVENUE }} />Revenue</span>
        <span><i style={{ background: PROFIT }} />Gross profit</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Daily revenue and gross profit">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#B8AEA5' : '#EFE9E2'} strokeWidth={1} />
            <text x={left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6E625A">{compact(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x0 = left + i * band + (band - (barW * 2 + 2)) / 2;
          const label = `${d.day} · Revenue ${tk(d.revenue)} · Gross profit ${tk(d.profit)}`;
          return (
            <g key={d.day}>
              <rect x={left + i * band} y={top} width={band} height={plotH} fill="transparent"><title>{label}</title></rect>
              <path className="bar" d={bar(x0, d.revenue)} fill={REVENUE}><title>{label}</title></path>
              <path className="bar" d={bar(x0 + barW + 2, d.profit)} fill={PROFIT}><title>{label}</title></path>
              {i % labelEvery === 0 && (
                <text x={left + i * band + band / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#6E625A">{d.day.slice(5)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <details className="table-view">
        <summary>Show as table</summary>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Day</th><th className="num">Revenue</th><th className="num">Gross profit</th></tr></thead>
            <tbody>{data.map((d) => <tr key={d.day}><td>{d.day}</td><td className="num">{tk(d.revenue)}</td><td className="num">{tk(d.profit)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function niceStep(raw: number) {
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

const compact = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k` : String(v));
