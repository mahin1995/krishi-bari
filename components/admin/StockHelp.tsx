/** Plain-language explanation of how stock and cost work (shown on stock-related pages). */
export function StockHelp({ open = false }: { open?: boolean }) {
  return (
    <details className="help" open={open}>
      <summary>স্টক, ক্রয় আর উৎপাদন কীভাবে কাজ করে?</summary>
      <ul>
        <li><strong>স্টক বাড়ে</strong> দুইভাবে: <strong>ক্রয়</strong> (বাইরে থেকে কিনে আনলে) আর <strong>নিজস্ব উৎপাদন</strong> (নিজে চাষ/তৈরি করলে)।</li>
        <li><strong>স্টক কমে</strong> যখন অর্ডার &quot;নিশ্চিত&quot; করা হয়। অর্ডার বাতিল করলে স্টক আবার ফেরত আসে।</li>
        <li><strong>গড় ক্রয়মূল্য</strong> = স্টকে থাকা সব মালের মোট খরচ ÷ মোট পরিমাণ। নতুন দামে কিনলে গড় নতুন করে হিসাব হয়। বিক্রি হলে গড় বদলায় না।</li>
        <li><strong>স্টক সমন্বয়</strong> শুধু ভুল ঠিক করার জন্য: নষ্ট, হারানো বা গণনায় গরমিল। কম হলে মাইনাস দিন (যেমন -2)।</li>
        <li>ভুল ক্রয় বা উৎপাদন এন্ট্রি <strong>মুছলে</strong> স্টক ও গড় ক্রয়মূল্য আগের অবস্থায় ফিরে যায়; এন্ট্রিটা কারণসহ রেকর্ডে থাকে।</li>
      </ul>
    </details>
  );
}
