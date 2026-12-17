import Image from 'next/image';
import Link from 'next/link';
import { logout } from '@/app/admin/actions';
import { AdminIcon } from '@/components/admin/AdminIcon';
import { AdminShell } from '@/components/admin/AdminShell';
import { SectionTabs } from '@/components/admin/SectionTabs';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { requireAdmin } from '@/lib/auth/session';
import { db } from '@/lib/db';
import { AdminNav } from './AdminNav';

const todayLabel = () =>
  new Intl.DateTimeFormat('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' }).format(new Date());

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const [{ pending }] = await db.query<{ pending: number }>(`SELECT count(*)::int AS pending FROM orders WHERE status = 'PENDING'`);
  const name = admin.name || admin.username;

  const sidebar = (
    <>
      <Link href={admin.role === 'STAFF' ? '/admin/orders' : '/admin'} className="admin-brand">
        <Image src="/assets/krishi-bari-mark.webp" alt="" width={40} height={40} priority />
        <span><strong>কৃষি বাড়ি</strong><small>অ্যাডমিন প্যানেল</small></span>
      </Link>
      <AdminNav role={admin.role} pendingOrders={pending} />
      <div className="admin-user">
        <span className="avatar" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
        <span className="who"><strong>{name}</strong><small>{ROLE_LABELS[admin.role]}</small></span>
        <form action={logout}>
          <button className="icon-btn" type="submit" title="লগ আউট" aria-label="লগ আউট"><AdminIcon name="logout" /></button>
        </form>
      </div>
    </>
  );
  const topbar = (
    <>
      <span className="top-date"><AdminIcon name="calendar" size={16} /> {todayLabel()}</span>
      <Link href="/" target="_blank" className="btn ghost small"><AdminIcon name="store" size={16} /> দোকান দেখুন</Link>
    </>
  );

  return <AdminShell sidebar={sidebar} topbar={topbar}><SectionTabs role={admin.role} />{children}</AdminShell>;
}
