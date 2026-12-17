'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { navFor, tabActive } from '@/lib/admin/nav';
import type { Role } from '@/lib/auth/roles';

/** Tabs for the pages of the current menu section (hidden when the section has one page). */
export function SectionTabs({ role }: { role: Role }) {
  const pathname = usePathname();
  const section = navFor(role).find((s) => s.tabs.some((t) => tabActive(t.href, pathname)));
  if (!section || section.tabs.length < 2) return null;
  return (
    <nav className="section-tabs" aria-label={section.label}>
      {section.tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={tabActive(t.href, pathname) ? 'page' : undefined}>{t.label}</Link>
      ))}
    </nav>
  );
}
