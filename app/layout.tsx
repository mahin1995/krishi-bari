import type { Metadata, Viewport } from 'next';
import { Hind_Siliguri } from 'next/font/google';
import { IconDefs } from '@/components/IconDefs';
import './globals.css';

const hindSiliguri = Hind_Siliguri({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-hind-siliguri',
});

const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'কৃষি বাড়ি — দেশি কৃষিপণ্যের দোকান', template: '%s — কৃষি বাড়ি' },
  description: 'কৃষি বাড়িতে খুঁজে নিন মাশরুম, সরিষার তেল ও দেশি কৃষিপণ্য।',
  icons: { icon: { url: '/assets/krishi-bari-icon.png', type: 'image/png', sizes: '128x128' } },
};

export const viewport: Viewport = { themeColor: '#8E3E2B' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" className={hindSiliguri.variable}>
      <body>
        <IconDefs />
        {children}
      </body>
    </html>
  );
}
