import type { Metadata } from 'next';
import { login } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';

export const metadata: Metadata = { title: 'লগ ইন' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="login-wrap">
      <ActionForm action={login} className="card login-card">
        <h1>কৃষি বাড়ি অ্যাডমিন</h1>
        <input type="hidden" name="next" value={next ?? '/admin'} />
        <label>ইমেইল<input name="email" type="email" autoComplete="username" required /></label>
        <label>পাসওয়ার্ড<input name="password" type="password" autoComplete="current-password" required /></label>
        <SubmitButton>লগ ইন</SubmitButton>
      </ActionForm>
    </div>
  );
}
