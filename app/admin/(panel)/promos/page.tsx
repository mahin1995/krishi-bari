/* eslint-disable @next/next/no-img-element -- admin preview of an uploaded image */
import { deletePromoAction, saveCouponAction, savePromoAction } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { PageHeader } from '@/components/admin/PageHeader';
import { tk } from '@/lib/admin/format';
import { MANAGEMENT } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listCoupons } from '@/lib/services/coupons';
import { listPromos } from '@/lib/services/promos';
import { dhakaToday } from '@/lib/services/reports';

export const metadata = { title: 'অফার ও কুপন' };

type Coupon = Awaited<ReturnType<typeof listCoupons>>[number];
type Promo = Awaited<ReturnType<typeof listPromos>>[number];

function CouponFields({ c }: { c?: Coupon }) {
  return (
    <div className="form-grid">
      <label>কোড{c ? <input value={c.code} disabled /> : <input name="code" required minLength={3} maxLength={30} placeholder="যেমন EID10" style={{ textTransform: 'uppercase' }} />}</label>
      <label>ছাড়ের ধরন
        <select name="kind" defaultValue={c?.kind ?? 'PERCENT'}>
          <option value="PERCENT">শতাংশ (%)</option>
          <option value="FIXED">নির্দিষ্ট টাকা (৳)</option>
        </select>
      </label>
      <label>ছাড় (% বা ৳)<input name="value" type="number" min={0.01} step="0.01" required defaultValue={c?.value} /></label>
      <label>সর্বনিম্ন কেনাকাটা (৳)<input name="minOrder" type="number" min={0} step="0.01" defaultValue={c?.minOrder || ''} placeholder="০ = যেকোনো" /></label>
      <label>সর্বোচ্চ ছাড় (৳, % এর জন্য)<input name="maxDiscount" type="number" min={0.01} step="0.01" defaultValue={c?.maxDiscount ?? ''} placeholder="সীমা নেই" /></label>
      <label>কতবার ব্যবহার করা যাবে<input name="usageLimit" type="number" min={1} step={1} defaultValue={c?.usageLimit ?? ''} placeholder="সীমা নেই" /></label>
      <label>শুরু<input name="startsOn" type="date" defaultValue={c?.startsOn ?? ''} /></label>
      <label>শেষ<input name="endsOn" type="date" defaultValue={c?.endsOn ?? ''} /></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> চালু</label>
    </div>
  );
}

function PromoFields({ p, coupons }: { p?: Promo; coupons: Coupon[] }) {
  return (
    <div className="form-grid">
      <label className="wide">শিরোনাম<input name="title" required minLength={2} maxLength={120} defaultValue={p?.title} placeholder="যেমন: ঈদ অফার! সব পণ্যে ১০% ছাড়" /></label>
      <label className="wide">বিবরণ<textarea name="body" maxLength={600} defaultValue={p?.body ?? ''} rows={3} placeholder="অফারের বিস্তারিত" /></label>
      <label>ছবি (ঐচ্ছিক)<input name="image" type="file" accept="image/jpeg,image/png,image/webp,image/avif" /></label>
      {p?.image_url && <label className="check"><input type="checkbox" name="removeImage" /> বর্তমান ছবি সরান</label>}
      <label>কুপন দেখান
        <select name="couponId" defaultValue={p?.coupon_id ?? ''}>
          <option value="">কোনো কুপন নয়</option>
          {coupons.filter((c) => c.active || c.id === p?.coupon_id).map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
        </select>
      </label>
      <label>বাটনের লেখা<input name="buttonText" maxLength={40} defaultValue={p?.button_text ?? ''} placeholder="যেমন: এখনই কিনুন" /></label>
      <label>বাটনের লিংক<input name="buttonLink" maxLength={300} defaultValue={p?.button_link ?? ''} placeholder="/#products বা https://…" /></label>
      <label>শুরু<input name="startsOn" type="date" defaultValue={p?.starts_on ?? ''} /></label>
      <label>শেষ<input name="endsOn" type="date" defaultValue={p?.ends_on ?? ''} /></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={p?.active ?? true} /> চালু</label>
    </div>
  );
}

const running = (p: { active: boolean; starts_on?: string | null; ends_on?: string | null; startsOn?: string | null; endsOn?: string | null }, today: string) => {
  const s = p.starts_on ?? p.startsOn, e = p.ends_on ?? p.endsOn;
  if (!p.active) return { cls: 'CANCELLED', label: 'বন্ধ' };
  if (s && today < s) return { cls: 'PENDING', label: 'শুরু হয়নি' };
  if (e && today > e) return { cls: 'CANCELLED', label: 'মেয়াদ শেষ' };
  return { cls: 'DELIVERED', label: 'চলছে' };
};

export default async function PromosPage() {
  await requireRole(MANAGEMENT);
  const [coupons, promos] = await Promise.all([listCoupons(), listPromos()]);
  const today = dhakaToday();
  const live = promos.find((p) => running(p, today).label === 'চলছে');

  return (
    <>
      <PageHeader icon="gift" title="অফার ও কুপন" subtitle="ওয়েবসাইটে pop-up অফার দেখান আর কুপন কোড দিয়ে দামে ছাড় দিন।" />
      <details className="help">
        <summary>অফার আর কুপন কীভাবে কাজ করে?</summary>
        <ul>
          <li><strong>অফার (pop-up):</strong> ওয়েবসাইট খুললে একবার দেখায়; ক্রেতা বন্ধ করলে ১ দিন আর দেখায় না। একাধিক চালু থাকলে সবচেয়ে নতুনটা দেখায়।</li>
          <li><strong>কুপন:</strong> ক্রেতা অর্ডারের সময় কোড লিখলে পণ্যের দাম থেকে ছাড় কাটে। ছাড় রিপোর্টে বিক্রি থেকে বাদ যায়।</li>
          <li>ব্যবহার সীমা গোনা হয় বাতিল ছাড়া সব অর্ডারে। একবার তৈরি হলে কোড বদলানো যায় না (পুরনো অর্ডারের সাথে মিল রাখতে)।</li>
          <li>ওয়েবসাইটে দেখাতে কয়েক মিনিট লাগতে পারে।</li>
        </ul>
      </details>
      {live
        ? <p className="form-msg ok">এখন ওয়েবসাইটে দেখাচ্ছে: <strong>{live.title}</strong></p>
        : <p className="muted">এখন কোনো অফার চলছে না।</p>}

      <h2>Pop-up অফার</h2>
      <ActionForm action={savePromoAction} className="card" resetOnSuccess>
        <h2>নতুন অফার</h2>
        <PromoFields coupons={coupons} />
        <div className="form-actions"><SubmitButton>অফার সংরক্ষণ করুন</SubmitButton></div>
      </ActionForm>
      {promos.map((p) => {
        const st = running(p, today);
        return (
          <details key={p.id} className="card">
            <summary className="promo-preview">
              {p.image_url && <img src={p.image_url} alt="" />}
              <span><strong>{p.title}</strong> <span className={`badge ${st.cls}`}>{st.label}</span>
                {p.coupon_code && <> · কুপন <span className="coupon-code">{p.coupon_code}</span></>}<br />
                <span className="muted">{p.starts_on ?? 'আজ থেকে'} → {p.ends_on ?? 'যতদিন চালু'}</span>
              </span>
            </summary>
            <ActionForm action={savePromoAction}>
              <input type="hidden" name="id" value={p.id} />
              <PromoFields p={p} coupons={coupons} />
              <div className="form-actions"><SubmitButton>পরিবর্তন সংরক্ষণ</SubmitButton></div>
            </ActionForm>
            <ActionForm action={deletePromoAction} className="form-actions" confirm={`"${p.title}" অফারটি মুছে ফেলবেন?`}>
              <input type="hidden" name="id" value={p.id} />
              <SubmitButton className="btn small danger">অফার মুছুন</SubmitButton>
            </ActionForm>
          </details>
        );
      })}

      <h2>কুপন কোড</h2>
      <ActionForm action={saveCouponAction} className="card" resetOnSuccess>
        <h2>নতুন কুপন</h2>
        <CouponFields />
        <div className="form-actions"><SubmitButton>কুপন তৈরি করুন</SubmitButton></div>
      </ActionForm>
      <div className="table-wrap">
        <table>
          <thead><tr><th>কোড</th><th>ছাড়</th><th>শর্ত</th><th>মেয়াদ</th><th className="num">ব্যবহার</th><th className="num">দেওয়া ছাড়</th><th>অবস্থা</th><th></th></tr></thead>
          <tbody>
            {coupons.length === 0 && <tr><td colSpan={8} className="muted">এখনো কোনো কুপন নেই।</td></tr>}
            {coupons.map((c) => {
              const st = running(c, today);
              return (
                <tr key={c.id} className={c.active ? undefined : 'inactive'}>
                  <td><span className="coupon-code">{c.code}</span></td>
                  <td>{c.kind === 'PERCENT' ? `${c.value}%` : tk(c.value)}{c.maxDiscount !== null && c.kind === 'PERCENT' && <span className="muted"> (সর্বোচ্চ {tk(c.maxDiscount)})</span>}</td>
                  <td>{c.minOrder > 0 ? `${tk(c.minOrder)}+ কিনলে` : 'যেকোনো'}</td>
                  <td>{c.startsOn ?? '—'} → {c.endsOn ?? '—'}</td>
                  <td className="num">{c.used}{c.usageLimit !== null && ` / ${c.usageLimit}`}</td>
                  <td className="num">{tk(c.discountGiven)}</td>
                  <td><span className={`badge ${st.cls}`}>{st.label}</span></td>
                  <td>
                    <details>
                      <summary className="btn small">বদলান</summary>
                      <ActionForm action={saveCouponAction}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="code" value={c.code} />
                        <CouponFields c={c} />
                        <div className="form-actions"><SubmitButton className="btn small">সংরক্ষণ</SubmitButton></div>
                      </ActionForm>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
