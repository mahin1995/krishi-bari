/** Plain-language explanation of how stock and cost work (shown on stock-related pages). */
export function StockHelp({ open = false }: { open?: boolean }) {
  return (
    <details className="help" open={open}>
      <summary>স্টক, ক্রয় আর উৎপাদন কীভাবে কাজ করে?</summary>
      <ul>
        <li><strong>স্টক বাড়ে</strong> দুইভাবে: <strong>ক্রয়</strong> (বাইরে থেকে কিনে আনলে) আর <strong>নিজস্ব উৎপাদন</strong> (নিজে চাষ/তৈরি করলে)।</li>
        <li>অর্ডার <strong>&quot;নিশ্চিত&quot;</strong> করলে মাল <strong>বুক</strong> হয় (অন্য কেউ সেটা কিনতে পারে না), আর <strong>&quot;ডেলিভারি হয়েছে&quot;</strong> করলে স্টক থেকে কমে ও টাকা ক্যাশে ঢোকে। বাতিল করলে বুকিং উঠে যায়।</li>
        <li>স্টক আরও কমে <strong>নষ্ট মাল</strong> (পচা/ভাঙা, ক্ষতি হিসেবে রিপোর্টে আসে) আর <strong>পাইকারি বিক্রি</strong> (অন্য ব্যবসায়ীর কাছে বিক্রি) লিখলে। রিফান্ডে ভালো মাল ফেরত এলে স্টকে ফিরে আসে।</li>
        <li><strong>গড় ক্রয়মূল্য</strong> = স্টকে থাকা সব মালের মোট খরচ ÷ মোট পরিমাণ। নতুন দামে কিনলে গড় নতুন করে হিসাব হয়। বিক্রি হলে গড় বদলায় না।</li>
        <li><strong>গণনা ঠিক করুন</strong> শুধু গুনে মিল না পেলে: কত বাড়বে/কমবে আর কারণ দিন, দাম লাগে না (কম হলে মাইনাস, যেমন -2)। নষ্ট মালের জন্য &quot;নষ্ট মাল&quot; পাতা ব্যবহার করুন।</li>
        <li>ভুল ক্রয় বা উৎপাদন এন্ট্রি <strong>মুছলে</strong> স্টক ও গড় ক্রয়মূল্য আগের অবস্থায় ফিরে যায়; এন্ট্রিটা কারণসহ রেকর্ডে থাকে।</li>
      </ul>
    </details>
  );
}
