import type { ReactNode } from 'react';
import { AdminIcon, type AdminIconName } from './AdminIcon';

/** Page title with icon, one-line explanation and optional actions on the right. */
export function PageHeader({ icon, title, subtitle, children }: { icon: AdminIconName; title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-header">
      <span className="page-icon"><AdminIcon name={icon} size={22} /></span>
      <div className="page-titles">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}
