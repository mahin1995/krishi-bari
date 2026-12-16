import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="shell product-page">
      <section className="empty">
        <h1>পণ্য পাওয়া যায়নি</h1>
        <Link className="button primary" href="/#products">সব পণ্য দেখুন</Link>
      </section>
    </main>
  );
}
