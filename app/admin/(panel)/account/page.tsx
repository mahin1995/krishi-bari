import { changeOwnPasswordAction } from '@/app/admin/actions';
import { PageHeader } from '@/components/admin/PageHeader';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { ROLE_HELP, ROLE_LABELS } from '@/lib/auth/roles';
import { requireAdmin } from '@/lib/auth/session';

export const metadata = { title: 'আমার অ্যাকাউন্ট' };

export default async function AccountPage() {
  const me = await requireAdmin();
  return (
    <>
      <PageHeader icon="user" title="আমার অ্যাকাউন্ট" subtitle="আপনার তথ্য ও পাসওয়ার্ড।" />
      <section className="card">
        <p><strong>{me.name || '—'}</strong> · ইউজারনেম: <code>{me.username}</code></p>
        <p>ভূমিকা: <strong>{ROLE_LABELS[me.role]}</strong> — {ROLE_HELP[me.role]}</p>
      </section>
      <ActionForm action={changeOwnPasswordAction} className="card" resetOnSuccess>
        <h2>পাসওয়ার্ড বদলান</h2>
        <div className="form-grid">
          <label>বর্তমান পাসওয়ার্ড<input name="current" type="password" required autoComplete="current-password" /></label>
          <label>নতুন পাসওয়ার্ড (অন্তত ১০ অক্ষর)<input name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
          <label>নতুন পাসওয়ার্ড আবার<input name="confirm" type="password" required minLength={10} autoComplete="new-password" /></label>
        </div>
        <div className="form-actions"><SubmitButton>পাসওয়ার্ড বদলান</SubmitButton></div>
      </ActionForm>
    </>
  );
}
