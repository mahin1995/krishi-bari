import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { closeMonthAction, reopenMonthAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { monthLabel, tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { currentMonth } from '@/lib/services/month-lock';
import { getMonthlySeries } from '@/lib/services/reports';

export const metadata = { title: 'মাস বন্ধ' };

export default async function MonthsPage() {
  const admin = await requireRole(MANAGEMENT);
  const now = currentMonth();
  const months = await getMonthlySeries(now, 12);
  const isOwner = admin.role === 'OWNER';

  return (
    <>
      <PageHeader icon="lock" title="মাস বন্ধ" subtitle="মাস শেষে হিসাব চূড়ান্ত করে বন্ধ করুন, যাতে পরে ভুল করে বদলে না যায়।" />
      <details className="help" open>
        <summary>মাস বন্ধ করলে কী হয়?</summary>
        <ul>
          <li>ওই মাসের তারিখে আর নতুন ক্রয়, উৎপাদন, খরচ লেখা বা মুছে ফেলা যায় না। ফলে মাসের হিসাব আর বদলায় না।</li>
          <li>নিজস্ব উৎপাদনের <strong>আসল খরচ/ইউনিট</strong> স্থির হয়, আর পরের মাসের আনুমানিক খরচ হিসেবে সেটা বসে যায়।</li>
          <li>মাসের লাভ-ক্ষতির একটা কপি রাখা হয়।</li>
          <li>মাস শেষ হওয়ার পরেই বন্ধ করা যায়। সব ক্রয়, উৎপাদন আর খরচ লেখা শেষ হলে বন্ধ করুন।</li>
          <li>ভুল ধরা পড়লে মালিক মাসটি <strong>আবার খুলতে</strong> পারেন, ঠিক করে আবার বন্ধ করবেন।</li>
          {!isOwner && <li><strong>শুধু মালিক (Owner) মাস বন্ধ বা খুলতে পারেন।</strong></li>}
        </ul>
      </details>
      <div className="table-wrap">
        <table>
          <thead><tr><th>মাস</th><th className="num">বিক্রি</th><th className="num">নিট লাভ</th><th>অবস্থা</th><th></th></tr></thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <td><Link href={`/admin/reports?month=${m.month}`}>{monthLabel(m.month)}</Link></td>
                <td className="num">{tk(m.revenue)}</td><td className={m.netProfit < 0 ? 'num neg' : 'num'}>{tk(m.netProfit)}</td>
                <td><span className={`badge ${m.closed ? 'CLOSED' : 'OPEN'}`}>{m.closed ? '🔒 বন্ধ' : m.month === now ? 'চলতি মাস' : 'খোলা'}</span></td>
                <td>
                  {isOwner && m.month < now && (
                    m.closed ? (
                      <ActionForm action={reopenMonthAction} className="inline-form" confirm={`${monthLabel(m.month)} আবার খুলবেন? এরপর এই মাসের এন্ট্রি বদলানো যাবে।`}>
                        <input type="hidden" name="month" value={m.month} />
                        <SubmitButton className="btn small">আবার খুলুন</SubmitButton>
                      </ActionForm>
                    ) : (
                      <ActionForm action={closeMonthAction} className="inline-form" confirm={`${monthLabel(m.month)} বন্ধ করবেন? এরপর এই মাসে কোনো এন্ট্রি দেওয়া বা মোছা যাবে না।`}>
                        <input type="hidden" name="month" value={m.month} />
                        <SubmitButton className="btn small primary">মাস বন্ধ করুন</SubmitButton>
                      </ActionForm>
                    )
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
