import type { Metadata } from 'next';
import Image from 'next/image';
import { login } from '@/app/admin/actions';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';

export const metadata: Metadata = { title: 'লগ ইন' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="login-wrap">
      <ActionForm action={login} className="card login-card">
        <div className="login-brand">
          <Image src="/assets/krishi-bari-mark.webp" alt="কৃষি বাড়ি" width={72} height={72} priority />
          <h1>কৃষি বাড়ি অ্যাডমিন</h1>
          <p>স্বাগতম! চালিয়ে যেতে লগ ইন করুন।</p>
        </div>
        <input type="hidden" name="next" value={next ?? '/admin'} />
        <label>ইউজারনেম<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="যেমন: mahin" required /></label>
        <label>পাসওয়ার্ড<input name="password" type="password" autoComplete="current-password" required /></label>
        <SubmitButton>লগ ইন করুন</SubmitButton>
      </ActionForm>
    </div>
  );
}
