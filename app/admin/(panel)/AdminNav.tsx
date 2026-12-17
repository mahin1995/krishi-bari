'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AdminIcon } from '@/components/admin/AdminIcon';
import { navFor, tabActive } from '@/lib/admin/nav';
import type { Role } from '@/lib/auth/roles';

export function AdminNav({ role, pendingOrders = 0 }: { role: Role; pendingOrders?: number }) {
  const pathname = usePathname();
  return (
    <nav className="admin-nav" aria-label="অ্যাডমিন মেনু">
      {navFor(role).map((s) => {
        const href = s.tabs[0].href;
        const active = s.tabs.some((t) => tabActive(t.href, pathname));
        return (
          <Link key={s.label} href={href} aria-current={active ? 'page' : undefined}>
            <AdminIcon name={s.icon} />
            <span>{s.label}</span>
            {href === '/admin/orders' && pendingOrders > 0 && <span className="nav-count" title="অপেক্ষমাণ অর্ডার">{pendingOrders}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
