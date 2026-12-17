import type { Metadata } from 'next';
import './admin.css';

export const metadata: Metadata = { title: { default: 'অ্যাডমিন', template: '%s · কৃষি বাড়ি অ্যাডমিন' }, robots: { index: false, follow: false } };

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="admin-root">{children}</div>;
}
