import Image from 'next/image';
import { Catalog } from '@/components/Catalog';
import { Icon } from '@/components/Icon';
import { VideoSection } from '@/components/VideoSection';
import { getCategories, getProducts } from '@/lib/products';

export const revalidate = 300;

export default async function HomePage() {
  const [products, categories] = await Promise.all([getProducts(), getCategories()]);
  return (
    <main>
      <div className="shell hero-shell">
        <section className="hero" aria-labelledby="hero-heading">
          <div className="hero-copy">
            <div className="eyebrow hero-kicker"><span></span> মাঠের স্বাদ, ঘরের রান্নায়</div>
            <h1 id="hero-heading">মাটির ঘ্রাণ,<br /><em>ঘরের স্বাদ।</em></h1>
            <p>অয়েস্টার মাশরুম, ঘানির সরিষার তেল আর নিত্যদিনের দেশি কৃষিপণ্য। আপনার রান্নাঘরের জন্য এক জায়গায়।</p>
            <a className="button hero-button" href="#products">পণ্য দেখুন <Icon name="left" /></a>
          </div>
          <div className="hero-visual">
            <Image src="/assets/hero.webp" alt="বেতের ঝুড়িতে অয়েস্টার মাশরুম, পাশে সরিষার তেলের বোতল ও সরিষা ফুল" width={960} height={650} priority sizes="(max-width: 900px) 100vw, 650px" />
            <span className="photo-label"><i></i> মাশরুম ও সরিষার তেল</span>
          </div>
        </section>
        <div className="benefits" aria-label="দোকানের বৈশিষ্ট্য">
          <div><span className="benefit-icon"><Icon name="leaf" /></span><span><strong>দেশি কৃষিপণ্য</strong><small>রান্নাঘরের পরিচিত উপকরণ</small></span></div>
          <div><span className="benefit-icon"><Icon name="box" /></span><span><strong>পরিমাণ দেখে কিনুন</strong><small>প্রতিটি পণ্যের ওজন ও দাম দেখুন</small></span></div>
          <div><span className="benefit-icon"><Icon name="truck" /></span><span><strong>ডেলিভারি হিসাব</strong><small>এলাকা অনুযায়ী খরচ দেখুন</small></span></div>
        </div>
      </div>

      <Catalog products={products} categories={categories} />

      <VideoSection videoId="qSIAsoTUgsU" title="কৃষি বাড়ির বিজ্ঞাপন ভিডিও" />

      <section className="shell about-section" id="about">
        <div className="about-inner">
          <span className="brand-frame about-logo"><Image src="/assets/krishi-bari-logo.webp" width={95} height={120} alt="" /></span>
          <div>
            <div className="eyebrow"><span></span> আমাদের কথা</div>
            <h2>দেশি কৃষিপণ্য, এক ঠিকানায়</h2>
            <p>কৃষি বাড়িতে মাশরুম, সরিষার তেল, মধু, মসলা, চাল ও ডালের মতো রান্নাঘরের পরিচিত উপকরণ একসঙ্গে খুঁজে পাবেন।</p>
          </div>
          <a href="#products" className="button secondary">সংগ্রহ দেখুন <Icon name="left" /></a>
        </div>
      </section>
    </main>
  );
}
