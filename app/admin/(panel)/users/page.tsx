import { createUserAction, resetPasswordAction, updateUserAction } from '@/app/admin/actions';
import { PageHeader } from '@/components/admin/PageHeader';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { dateTime } from '@/lib/admin/format';
import { OWNER_ONLY, ROLE_HELP, ROLE_LABELS, ROLES } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { listUsers } from '@/lib/services/users';

export const metadata = { title: 'ইউজার ও ভূমিকা' };

function RoleSelect({ value }: { value?: string }) {
  return (
    <select name="role" required defaultValue={value ?? 'STAFF'} aria-label="ভূমিকা">
      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
    </select>
  );
}

export default async function UsersPage() {
  const me = await requireRole(OWNER_ONLY);
  const users = await listUsers();
  return (
    <>
      <PageHeader icon="users" title="ইউজার ও ভূমিকা" subtitle="কে লগ ইন করতে পারবে আর কী কী করতে পারবে, এখান থেকে ঠিক করুন।" />
      <details className="help" open>
        <summary>কোন ভূমিকা কী করতে পারে</summary>
        <ul>{ROLES.map((r) => <li key={r}><strong>{ROLE_LABELS[r]}:</strong> {ROLE_HELP[r]}</li>)}</ul>
      </details>

      <ActionForm action={createUserAction} className="card" resetOnSuccess>
        <h2>নতুন ইউজার</h2>
        <div className="form-grid">
          <label>নাম<input name="name" required maxLength={100} /></label>
          <label>ইউজারনেম (লগ ইনের জন্য)<input name="username" required minLength={3} maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9._@\-]{2,63}" title="ইংরেজি অক্ষর, সংখ্যা আর . _ - ; ফাঁকা জায়গা নয়" autoCapitalize="none" spellCheck={false} autoComplete="off" placeholder="যেমন: rahim" /></label>
          <label>পাসওয়ার্ড (অন্তত ১০ অক্ষর)<input name="password" type="password" required minLength={10} autoComplete="new-password" /></label>
          <label>ভূমিকা<RoleSelect /></label>
        </div>
        <div className="form-actions"><SubmitButton>ইউজার তৈরি করুন</SubmitButton></div>
      </ActionForm>

      <div className="table-wrap">
        <table>
          <thead><tr><th>নাম</th><th>ইউজারনেম</th><th>সম্পাদনা</th><th>নতুন পাসওয়ার্ড</th><th>তৈরি</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.active ? undefined : 'inactive'}>
                <td colSpan={1}>{u.name || '—'}{u.id === me.id && ' (আপনি)'}</td>
                <td><code>{u.username}</code></td>
                <td>
                  <ActionForm action={updateUserAction} className="inline-form">
                    <input type="hidden" name="id" value={u.id} />
                    <input name="name" required maxLength={100} defaultValue={u.name} style={{ width: 120 }} aria-label="নাম" />
                    <input name="username" required minLength={3} maxLength={64} defaultValue={u.username} style={{ width: 140 }} aria-label="ইউজারনেম" autoCapitalize="none" spellCheck={false} />
                    <RoleSelect value={u.role} />
                    <label className="check"><input type="checkbox" name="active" defaultChecked={u.active} /> সক্রিয়</label>
                    <SubmitButton className="btn small">সংরক্ষণ</SubmitButton>
                  </ActionForm>
                </td>
                <td>
                  <ActionForm action={resetPasswordAction} className="inline-form" resetOnSuccess>
                    <input type="hidden" name="id" value={u.id} />
                    <input name="password" type="password" required minLength={10} placeholder="নতুন পাসওয়ার্ড" autoComplete="new-password" style={{ width: 140 }} aria-label="নতুন পাসওয়ার্ড" />
                    <SubmitButton className="btn small">সেট করুন</SubmitButton>
                  </ActionForm>
                </td>
                <td>{dateTime(new Date(u.created_at))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">ইউজার মোছা হয় না, নিষ্ক্রিয় করা হয়; ফলে তাঁর করা এন্ট্রিতে নাম থেকে যায়। নিষ্ক্রিয় ইউজার সাথে সাথে লগ ইন হারায়।</p>
    </>
  );
}
