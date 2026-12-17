'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AdminIcon } from '@/components/admin/AdminIcon';
import { navFor, linkActive, type NavLink } from '@/lib/admin/nav';
import type { Role } from '@/lib/auth/roles';

export function AdminNav({ role, pendingOrders = 0 }: { role: Role; pendingOrders?: number }) {
  const pathname = usePathname();
  const item = (t: NavLink) => (
    <Link key={t.href} href={t.href} aria-current={linkActive(t.href, pathname) ? 'page' : undefined}>
      <AdminIcon name={t.icon} />
      <span>{t.label}</span>
      {t.href === '/admin/orders' && pendingOrders > 0 && <span className="nav-count" title="অপেক্ষমাণ অর্ডার">{pendingOrders}</span>}
    </Link>
  );
  return (
    <nav className="admin-nav" aria-label="অ্যাডমিন মেনু">
      {navFor(role).map((s) => s.links.length === 1 && s.links[0].label === s.label ? item(s.links[0]) : (
        <div key={s.label} className="nav-group">
          <span className="nav-title">{s.label}</span>
          {s.links.map(item)}
        </div>
      ))}
    </nav>
  );
}
