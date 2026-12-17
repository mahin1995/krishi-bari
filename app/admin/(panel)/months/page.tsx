import { redirect } from 'next/navigation';

/** Month closing now lives on the monthly report; keep old links working. */
export default function MonthsPage() {
  redirect('/admin/reports#month-close');
}
