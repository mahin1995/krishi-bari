import Link from 'next/link';
import { AdminIcon } from '@/components/admin/AdminIcon';
import { PageHeader } from '@/components/admin/PageHeader';
import { tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { currentMonth, monthBounds } from '@/lib/services/month-lock';
import { getPayables, getPaymentsTotal } from '@/lib/services/payables';

export const metadata = { title: 'সরবরাহকারীর বাকি' };

export default async function PayablesPage() {
  await requireRole(MANAGEMENT);
  const { from, to } = monthBounds(currentMonth());
  const [rows, paidThisMonth] = await Promise.all([getPayables(), getPaymentsTotal(from, to)]);
  const owing = rows.filter((r) => r.due > 0);
  const totalDue = owing.reduce((s, r) => s + r.due, 0);
  const advances = rows.filter((r) => r.due < 0);

  return (
    <>
      <PageHeader icon="vendor" title="সরবরাহকারীর বাকি" subtitle="কোন সরবরাহকারীর কাছে কত টাকা বাকি আছে। নাম বা “টাকা দিন”-এ ক্লিক করে খাতা দেখুন আর পরিশোধ লিখুন।">
        <Link className="btn primary" href="/admin/purchases">+ মাল কেনা</Link>
      </PageHeader>

      <div className="kpis">
        <div className={`kpi highlight ${totalDue > 0 ? 'bad' : 'good'}`}><span className="kpi-icon"><AdminIcon name="vendor" /></span>
          <span className="kpi-label">মোট বাকি</span><strong>{tk(totalDue)}</strong><small>সব সরবরাহকারী মিলিয়ে</small></div>
        <div className="kpi"><span className="kpi-icon"><AdminIcon name="users" /></span>
          <span className="kpi-label">যাঁদের কাছে বাকি</span><strong>{owing.length} জন</strong>
          <small>{advances.length > 0 ? `${advances.length} জনকে অগ্রিম দেওয়া আছে` : 'অগ্রিম কাউকে দেওয়া নেই'}</small></div>
        <div className="kpi"><span className="kpi-icon"><AdminIcon name="money" /></span>
          <span className="kpi-label">এই মাসে বাকি শোধ</span><strong>{tk(paidThisMonth)}</strong><small>পরে দেওয়া টাকা (ক্যাশ বই থেকে বাদ গেছে)</small></div>
      </div>

      <details className="help">
        <summary>বাকির হিসাব কীভাবে চলে?</summary>
        <ul>
          <li><strong>মাল কেনার সময়</strong> “পুরোটা দিয়েছি”, “কিছু দিয়েছি” বা “পুরোটা বাকি” বেছে নিন। যা দিলেন শুধু সেটাই ক্যাশ থেকে বাদ যায়, বাকিটা এখানে ওঠে।</li>
          <li><strong>পরে টাকা দিলে</strong> সরবরাহকারীর খাতায় “পরিশোধ লিখুন”। ক্যাশ বই থেকে সেই টাকা বাদ যাবে আর বাকি কমবে। ব্যাংক বা বিকাশে দিলেও ক্যাশ বই থেকেই বাদ যায়।</li>
          <li><strong>আগের বাকি</strong> (এই হিসাব শুরুর আগের) থাকলে “সরবরাহকারী ও ক্রেতা” পাতায় সেই সরবরাহকারীর “আগের বাকি” ঘরে লিখুন।</li>
          <li>লাভের হিসাব এতে বদলায় না: মালের খরচ ধরা হয় যখন মাল বিক্রি হয়, টাকা কবে দিলেন তা দেখে নয়।</li>
        </ul>
      </details>

      <div className="table-wrap">
        <table>
          <thead><tr><th>সরবরাহকারী</th><th>ফোন</th><th className="num">মোট কেনা</th><th className="num">মোট দেওয়া</th><th className="num">বাকি</th><th>শেষ কেনা</th><th>শেষ পরিশোধ</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="muted">এখনো কোনো ক্রয় নেই।</td></tr>}
            {rows.map((r) => (
              <tr key={r.vendorId}>
                <td><Link href={`/admin/payables/${r.vendorId}`}><strong>{r.name}</strong></Link></td>
                <td>{r.phone ? <a href={`tel:${r.phone}`}>{r.phone}</a> : <span className="muted">—</span>}</td>
                <td className="num">{tk(r.opening + r.purchased)}</td>
                <td className="num">{tk(r.paidAtPurchase + r.paidLater)}</td>
                <td className="num">{r.due > 0 ? <strong className="neg">{tk(r.due)}</strong> : r.due < 0 ? <span className="badge OPEN">অগ্রিম {tk(-r.due)}</span> : <span className="muted">নেই</span>}</td>
                <td>{r.lastPurchase ?? '—'}</td><td>{r.lastPayment ?? '—'}</td>
                <td>{r.due > 0
                  ? <Link className="btn small primary" href={`/admin/payables/${r.vendorId}#pay`}>টাকা দিন</Link>
                  : <Link className="btn small ghost" href={`/admin/payables/${r.vendorId}`}>খাতা</Link>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
