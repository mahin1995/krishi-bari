'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AdminIcon, type AdminIconName } from '@/components/admin/AdminIcon';
import type { Role } from '@/lib/auth/roles';

const M: readonly Role[] = ['OWNER', 'MANAGER'];
const ALL: readonly Role[] = ['OWNER', 'MANAGER', 'STAFF'];
const O: readonly Role[] = ['OWNER'];

type NavLink = [href: string, label: string, icon: AdminIconName, roles: readonly Role[]];
const GROUPS: { title: string; links: NavLink[] }[] = [
  { title: 'শুরু', links: [['/admin', 'ড্যাশবোর্ড', 'dashboard', M]] },
  {
    title: 'কেনা-বেচা',
    links: [
      ['/admin/orders', 'অনলাইন অর্ডার', 'orders', ALL], ['/admin/wholesale', 'পাইকারি বিক্রি', 'handshake', M],
      ['/admin/purchases', 'মাল কেনা', 'purchase', M], ['/admin/promos', 'অফার ও কুপন', 'gift', M],
    ],
  },
  {
    title: 'মালপত্র',
    links: [
      ['/admin/inventory', 'স্টক (সব মাল)', 'stock', M], ['/admin/production', 'নিজে তৈরি (উৎপাদন)', 'production', M],
      ['/admin/damages', 'নষ্ট মাল', 'broken', M], ['/admin/products', 'পণ্যের তালিকা', 'products', M],
    ],
  },
  {
    title: 'টাকার হিসাব',
    links: [
      ['/admin/cash', 'ক্যাশ বই', 'money', M], ['/admin/expenses', 'অন্যান্য খরচ', 'expense', M],
      ['/admin/reports', 'মাসিক রিপোর্ট', 'report', M], ['/admin/months', 'মাস বন্ধ', 'lock', M],
    ],
  },
  {
    title: 'সেটিংস',
    links: [
      ['/admin/vendors', 'সরবরাহকারী ও ক্রেতা', 'vendor', M], ['/admin/delivery-zones', 'ডেলিভারি এলাকা', 'truck', M],
      ['/admin/categories', 'ক্যাটাগরি', 'tag', M], ['/admin/users', 'ইউজার ও ভূমিকা', 'users', O], ['/admin/account', 'আমার অ্যাকাউন্ট', 'user', ALL],
    ],
  },
];

export function AdminNav({ role, pendingOrders = 0 }: { role: Role; pendingOrders?: number }) {
  const pathname = usePathname();
  return (
    <nav className="admin-nav" aria-label="অ্যাডমিন মেনু">
      {GROUPS.map((group) => {
        const links = group.links.filter(([, , , roles]) => roles.includes(role));
        if (!links.length) return null;
        return (
          <div key={group.title} className="nav-group">
            <span className="nav-title">{group.title}</span>
            {links.map(([href, label, icon]) => {
              const active = href === '/admin' ? pathname === href : pathname.startsWith(href);
              return (
                <Link key={href} href={href} aria-current={active ? 'page' : undefined}>
                  <AdminIcon name={icon} />
                  <span>{label}</span>
                  {href === '/admin/orders' && pendingOrders > 0 && <span className="nav-count" title="অপেক্ষমাণ অর্ডার">{pendingOrders}</span>}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
