'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Role } from '@/lib/auth/roles';

const M: readonly Role[] = ['OWNER', 'MANAGER'];
const ALL: readonly Role[] = ['OWNER', 'MANAGER', 'STAFF'];
const O: readonly Role[] = ['OWNER'];

const GROUPS: { title: string; links: [href: string, label: string, roles: readonly Role[]][] }[] = [
  { title: 'বিক্রি', links: [['/admin', 'ড্যাশবোর্ড', M], ['/admin/orders', 'অর্ডার', ALL], ['/admin/products', 'পণ্য', M]] },
  {
    title: 'স্টক ও খরচ',
    links: [['/admin/inventory', 'স্টক', M], ['/admin/purchases', 'ক্রয় (কেনা)', M], ['/admin/production', 'নিজস্ব উৎপাদন', M], ['/admin/expenses', 'অন্যান্য খরচ', M]],
  },
  { title: 'হিসাব', links: [['/admin/reports', 'মাসিক রিপোর্ট', M], ['/admin/months', 'মাস বন্ধ', M]] },
  {
    title: 'সেটিংস',
    links: [['/admin/vendors', 'সরবরাহকারী', M], ['/admin/delivery-zones', 'ডেলিভারি এলাকা', M], ['/admin/categories', 'ক্যাটাগরি', M], ['/admin/users', 'ইউজার ও ভূমিকা', O], ['/admin/account', 'আমার অ্যাকাউন্ট', ALL]],
  },
];

export function AdminNav({ role }: { role: Role }) {
  const pathname = usePathname();
  return (
    <nav className="admin-nav" aria-label="অ্যাডমিন মেনু">
      {GROUPS.map((group) => {
        const links = group.links.filter(([, , roles]) => roles.includes(role));
        if (!links.length) return null;
        return (
          <div key={group.title} className="nav-group">
            <span className="nav-title">{group.title}</span>
            {links.map(([href, label]) => {
              const active = href === '/admin' ? pathname === href : pathname.startsWith(href);
              return <Link key={href} href={href} aria-current={active ? 'page' : undefined}>{label}</Link>;
            })}
          </div>
        );
      })}
    </nav>
  );
}
