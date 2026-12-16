import Link from 'next/link';
import { logout } from '@/app/admin/actions';
import { requireAdmin } from '@/lib/auth/session';
import { AdminNav } from './AdminNav';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Link href="/admin" className="admin-brand">Krishi Bari <span>Admin</span></Link>
        <AdminNav />
        <div className="admin-user">
          <span>{admin.email}</span>
          <form action={logout}><button className="btn ghost small" type="submit">Log out</button></form>
          <Link href="/" target="_blank">View shop ↗</Link>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
