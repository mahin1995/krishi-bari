import Image from 'next/image';
import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer>
      <div className="shell footer-inner">
        <Link className="brand brand-frame" href="/">
          <Image className="brand-mark" src="/assets/krishi-bari-logo.webp" alt="কৃষি বাড়ি" width={90} height={60} />
        </Link>
        <p>প্রিভিউ · পণ্য, দাম ও ডেলিভারি চার্জ নমুনা হিসেবে দেওয়া হয়েছে।</p>
        <Link href="/#categories">ক্যাটাগরি দেখুন ↑</Link>
      </div>
    </footer>
  );
}
