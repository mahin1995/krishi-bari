'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { AdminIcon } from './AdminIcon';

/** Admin frame: fixed sidebar on desktop, slide-in drawer on mobile (closes on navigation and Esc). */
export function AdminShell({ sidebar, topbar, children }: { sidebar: ReactNode; topbar: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className={open ? 'admin-shell nav-open' : 'admin-shell'}>
      <aside className="admin-side" id="admin-sidebar">{sidebar}</aside>
      <button className="nav-backdrop" type="button" aria-label="মেনু বন্ধ করুন" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />
      <div className="admin-body">
        <header className="admin-top">
          <button className="icon-btn menu-btn" type="button" aria-label="মেনু" aria-expanded={open} aria-controls="admin-sidebar" onClick={() => setOpen((o) => !o)}>
            <AdminIcon name={open ? 'close' : 'menu'} size={20} />
          </button>
          {topbar}
        </header>
        <main className="admin-main">{children}</main>
      </div>
    </div>
  );
}
