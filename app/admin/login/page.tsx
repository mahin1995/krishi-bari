import type { Metadata } from 'next';
import { login } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="login-wrap">
      <ActionForm action={login} className="card login-card">
        <h1>Krishi Bari Admin</h1>
        <input type="hidden" name="next" value={next ?? '/admin'} />
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        <SubmitButton>Log in</SubmitButton>
      </ActionForm>
    </div>
  );
}
