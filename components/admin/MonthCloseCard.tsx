import { closeMonthAction, reopenMonthAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { monthLabel } from '@/lib/admin/format';

/** What closing a month does, in plain words (shown on the monthly report). */
export function MonthCloseHelp({ open = false }: { open?: boolean }) {
  return (
    <details className="help" open={open}>
      <summary>মাস বন্ধ করলে কী হয়?</summary>
      <ul>
        <li><strong>হিসাবে তালা পড়ে:</strong> ওই মাসের তারিখে আর নতুন মাল কেনা, পাইকারি বিক্রি, নষ্ট মাল, উৎপাদন, খরচ, ক্যাশ এন্ট্রি বা রিফান্ড লেখা যায় না, আগেরগুলো মোছাও যায় না। ফলে মাসের লাভ-ক্ষতি আর বদলায় না।</li>
        <li><strong>উৎপাদনের আসল খরচ স্থির হয়:</strong> মাসের মোট উৎপাদন খরচ ÷ উৎপাদিত পরিমাণ = আসল খরচ/ইউনিট। পরের মাসে নতুন উৎপাদনের আনুমানিক খরচ হিসেবে এটাই বসে।</li>
        <li><strong>রিপোর্টের একটা কপি রাখা হয়</strong>, তাই পরে দেখলেও একই সংখ্যা পাবেন।</li>
        <li><strong>যা আগের মতো চলে:</strong> অনলাইন অর্ডার নেওয়া ও ডেলিভারি, স্টক আর ক্যাশ বই। নতুন সব কাজ চলতি মাসে লেখা হয়।</li>
        <li><strong>কখন বন্ধ করবেন:</strong> মাস শেষ হওয়ার পর, ওই মাসের সব কেনা, উৎপাদন আর খরচ লেখা শেষ হলে। চলতি মাস বন্ধ করা যায় না।</li>
        <li><strong>ভুল ধরা পড়লে:</strong> মালিক মাসটা আবার খুলতে পারেন, ঠিক করে আবার বন্ধ করবেন। শুধু মালিক (Owner) মাস বন্ধ বা খুলতে পারেন।</li>
      </ul>
    </details>
  );
}

/** Close / reopen button for one month (owner only, past months only). */
export function MonthCloseButton({ month, closed, currentMonth, isOwner, small = false }: {
  month: string; closed: boolean; currentMonth: string; isOwner: boolean; small?: boolean;
}) {
  if (!isOwner || month >= currentMonth) return null;
  const label = monthLabel(month);
  return closed ? (
    <ActionForm action={reopenMonthAction} className="inline-form" confirm={`${label} আবার খুলবেন? এরপর এই মাসের এন্ট্রি বদলানো যাবে।`}>
      <input type="hidden" name="month" value={month} />
      <SubmitButton className={small ? 'btn small' : 'btn'}>🔓 আবার খুলুন</SubmitButton>
    </ActionForm>
  ) : (
    <ActionForm action={closeMonthAction} className="inline-form" confirm={`${label} বন্ধ করবেন? এরপর এই মাসে কোনো এন্ট্রি দেওয়া বা মোছা যাবে না।`}>
      <input type="hidden" name="month" value={month} />
      <SubmitButton className={small ? 'btn small primary' : 'btn primary'}>🔒 মাস বন্ধ করুন</SubmitButton>
    </ActionForm>
  );
}

/** Status of the selected month, the close button and the explanation. */
export function MonthCloseCard({ month, closed, currentMonth, isOwner }: { month: string; closed: boolean; currentMonth: string; isOwner: boolean }) {
  const label = monthLabel(month);
  const status = closed
    ? <>🔒 <strong>{label} বন্ধ</strong>: হিসাব চূড়ান্ত, আর বদলাবে না।</>
    : month >= currentMonth
      ? <>📅 <strong>{label} চলছে</strong>: মাস শেষ হলে বন্ধ করা যাবে।</>
      : <>🔓 <strong>{label} এখনো খোলা</strong>: সব কেনা, উৎপাদন আর খরচ লেখা শেষ হলে মাসটা বন্ধ করুন।</>;
  return (
    <section id="month-close" className={`card month-close ${closed ? 'closed' : 'open'}`}>
      <div className="month-close-row">
        <p>{status}</p>
        <MonthCloseButton month={month} closed={closed} currentMonth={currentMonth} isOwner={isOwner} />
      </div>
      {!isOwner && month < currentMonth && !closed && <p className="muted small">শুধু মালিক (Owner) মাস বন্ধ করতে পারেন।</p>}
      <MonthCloseHelp />
    </section>
  );
}
