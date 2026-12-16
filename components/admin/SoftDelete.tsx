import type { ActionState } from '@/lib/admin/action';
import { ActionForm, SubmitButton } from './ActionForm';

/**
 * "Delete" for a wrong entry. Nothing is erased: the row is marked deleted
 * with the reason and the user, and drops out of stock and reports.
 */
export function SoftDeleteForm({ action, id }: { action: (prev: ActionState, fd: FormData) => Promise<ActionState>; id: number }) {
  return (
    <ActionForm action={action} className="inline-form" confirm="এন্ট্রিটি মুছে ফেলবেন? রেকর্ডে থেকে যাবে, কিন্তু স্টক ও হিসাবে আর ধরা হবে না।">
      <input type="hidden" name="id" value={id} />
      <input name="reason" required minLength={3} maxLength={300} placeholder="মোছার কারণ" aria-label="মোছার কারণ" style={{ width: 130 }} />
      <SubmitButton className="btn small danger">মুছুন</SubmitButton>
    </ActionForm>
  );
}

/** Shown in place of the delete form on a soft-deleted row. */
export function DeletedNote({ reason, by }: { reason: string | null; by: string }) {
  return <span className="badge deleted" title={reason ?? ''}>মুছে ফেলা{by ? ` (${by})` : ''}: {reason}</span>;
}

/** Link that toggles ?deleted=1 to show/hide soft-deleted rows. */
export function ShowDeletedToggle({ href, showing }: { href: (deleted: boolean) => string; showing: boolean }) {
  return <a className="btn small ghost" href={href(!showing)}>{showing ? 'মুছে ফেলা এন্ট্রি লুকান' : 'মুছে ফেলা এন্ট্রিও দেখান'}</a>;
}
