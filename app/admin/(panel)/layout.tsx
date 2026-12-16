import Link from 'next/link';
import { logout } from '@/app/admin/actions';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { requireAdmin } from '@/lib/auth/session';
import { AdminNav } from './AdminNav';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Link href={admin.role === 'STAFF' ? '/admin/orders' : '/admin'} className="admin-brand">কৃষি বাড়ি <span>অ্যাডমিন</span></Link>
        <AdminNav role={admin.role} />
        <div className="admin-user">
          <span><strong>{admin.name || admin.email}</strong> · {ROLE_LABELS[admin.role]}</span>
          <form action={logout}><button className="btn ghost small" type="submit">লগ আউট</button></form>
          <Link href="/" target="_blank">দোকান দেখুন ↗</Link>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
