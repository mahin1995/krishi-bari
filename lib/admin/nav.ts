import type { AdminIconName } from '@/components/admin/AdminIcon';
import type { Role } from '@/lib/auth/roles';

const M: readonly Role[] = ['OWNER', 'MANAGER'];
const ALL: readonly Role[] = ['OWNER', 'MANAGER', 'STAFF'];
const O: readonly Role[] = ['OWNER'];

export interface NavLink { href: string; label: string; icon: AdminIconName; roles: readonly Role[] }
export interface NavSection { label: string; icon: AdminIconName; links: NavLink[] }

/** The whole admin menu: a one-page section is a plain link, a bigger one is a titled group. */
export const NAV: NavSection[] = [
  { label: 'ড্যাশবোর্ড', icon: 'dashboard', links: [{ href: '/admin', label: 'ড্যাশবোর্ড', icon: 'dashboard', roles: M }] },
  { label: 'পণ্য', icon: 'products', links: [{ href: '/admin/products', label: 'পণ্য', icon: 'products', roles: M }] },
  { label: 'অর্ডার', icon: 'orders', links: [{ href: '/admin/orders', label: 'অর্ডার', icon: 'orders', roles: ALL }] },
  {
    label: 'কেনা-বেচা', icon: 'handshake', links: [
      { href: '/admin/purchases', label: 'মাল কেনা', icon: 'purchase', roles: M },
      { href: '/admin/wholesale', label: 'পাইকারি বিক্রি', icon: 'handshake', roles: M },
    ],
  },
  {
    label: 'স্টক', icon: 'stock', links: [
      { href: '/admin/inventory', label: 'স্টক (সব মাল)', icon: 'stock', roles: M },
      { href: '/admin/production', label: 'নিজে তৈরি (উৎপাদন)', icon: 'production', roles: M },
      { href: '/admin/damages', label: 'নষ্ট মাল', icon: 'broken', roles: M },
    ],
  },
  {
    label: 'টাকার হিসাব', icon: 'money', links: [
      { href: '/admin/cash', label: 'ক্যাশ বই', icon: 'money', roles: M },
      { href: '/admin/payables', label: 'সরবরাহকারীর বাকি', icon: 'vendor', roles: M },
      { href: '/admin/expenses', label: 'অন্যান্য খরচ', icon: 'expense', roles: M },
      { href: '/admin/reports', label: 'মাসিক রিপোর্ট ও মাস বন্ধ', icon: 'report', roles: M },
    ],
  },
  {
    label: 'সেটিংস', icon: 'settings', links: [
      { href: '/admin/promos', label: 'অফার ও কুপন', icon: 'gift', roles: M },
      { href: '/admin/categories', label: 'ক্যাটাগরি', icon: 'tag', roles: M },
      { href: '/admin/vendors', label: 'সরবরাহকারী ও ক্রেতা', icon: 'vendor', roles: M },
      { href: '/admin/delivery-zones', label: 'ডেলিভারি এলাকা', icon: 'truck', roles: M },
      { href: '/admin/users', label: 'ইউজার ও ভূমিকা', icon: 'users', roles: O },
      { href: '/admin/account', label: 'আমার অ্যাকাউন্ট', icon: 'user', roles: ALL },
    ],
  },
];

export const linkActive = (href: string, pathname: string) =>
  href === '/admin' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

/** Sections the role can open, each with only the links it may see. */
export const navFor = (role: Role) =>
  NAV.map((s) => ({ ...s, links: s.links.filter((t) => t.roles.includes(role)) })).filter((s) => s.links.length > 0);
