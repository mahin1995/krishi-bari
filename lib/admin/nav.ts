import type { AdminIconName } from '@/components/admin/AdminIcon';
import type { Role } from '@/lib/auth/roles';

const M: readonly Role[] = ['OWNER', 'MANAGER'];
const ALL: readonly Role[] = ['OWNER', 'MANAGER', 'STAFF'];
const O: readonly Role[] = ['OWNER'];

export interface NavTab { href: string; label: string; roles: readonly Role[] }
export interface NavSection { label: string; icon: AdminIconName; tabs: NavTab[] }

/**
 * The whole admin menu. One sidebar entry per section; a section with more
 * than one page shows its pages as tabs at the top of each of them.
 */
export const NAV: NavSection[] = [
  { label: 'ড্যাশবোর্ড', icon: 'dashboard', tabs: [{ href: '/admin', label: 'ড্যাশবোর্ড', roles: M }] },
  { label: 'পণ্য', icon: 'products', tabs: [{ href: '/admin/products', label: 'পণ্য', roles: M }] },
  { label: 'অর্ডার', icon: 'orders', tabs: [{ href: '/admin/orders', label: 'অর্ডার', roles: ALL }] },
  {
    label: 'কেনা-বেচা', icon: 'handshake', tabs: [
      { href: '/admin/purchases', label: 'মাল কেনা', roles: M },
      { href: '/admin/wholesale', label: 'পাইকারি বিক্রি', roles: M },
    ],
  },
  {
    label: 'স্টক', icon: 'stock', tabs: [
      { href: '/admin/inventory', label: 'সব মাল', roles: M },
      { href: '/admin/production', label: 'নিজে তৈরি', roles: M },
      { href: '/admin/damages', label: 'নষ্ট মাল', roles: M },
    ],
  },
  {
    label: 'টাকার হিসাব', icon: 'money', tabs: [
      { href: '/admin/cash', label: 'ক্যাশ বই', roles: M },
      { href: '/admin/expenses', label: 'খরচ', roles: M },
      { href: '/admin/reports', label: 'রিপোর্ট', roles: M },
      { href: '/admin/months', label: 'মাস বন্ধ', roles: M },
    ],
  },
  {
    label: 'সেটিংস', icon: 'settings', tabs: [
      { href: '/admin/promos', label: 'অফার ও কুপন', roles: M },
      { href: '/admin/categories', label: 'ক্যাটাগরি', roles: M },
      { href: '/admin/vendors', label: 'সরবরাহকারী ও ক্রেতা', roles: M },
      { href: '/admin/delivery-zones', label: 'ডেলিভারি এলাকা', roles: M },
      { href: '/admin/users', label: 'ইউজার', roles: O },
      { href: '/admin/account', label: 'আমার অ্যাকাউন্ট', roles: ALL },
    ],
  },
];

export const tabActive = (href: string, pathname: string) =>
  href === '/admin' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

/** Sections the role can open, each with only the tabs it may see. */
export const navFor = (role: Role) =>
  NAV.map((s) => ({ ...s, tabs: s.tabs.filter((t) => t.roles.includes(role)) })).filter((s) => s.tabs.length > 0);
