import Link from 'next/link';
import { PageHeader } from '@/components/admin/PageHeader';
import { requireAdmin } from '@/lib/auth/session';
import { ROLE_LABELS } from '@/lib/auth/roles';

export const metadata = { title: 'অনুমতি নেই' };

export default async function NoAccessPage() {
  const admin = await requireAdmin();
  return (
    <section className="card">
      <PageHeader icon="lock" title="এই পাতা দেখার অনুমতি নেই" />
      <p>আপনার ভূমিকা: <strong>{ROLE_LABELS[admin.role]}</strong>। দরকার হলে মালিককে (Owner) আপনার ভূমিকা বদলাতে বলুন।</p>
      <Link className="btn primary" href="/admin/orders">অর্ডারে যান</Link>
    </section>
  );
}
