'use client';

import { createContext, useActionState, useContext, useEffect, useRef, useTransition, type FormEvent, type ReactNode } from 'react';
import type { ActionState } from '@/lib/admin/action';

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

const PendingContext = createContext(false);

/**
 * A form bound to an admin Server Action that shows its success / error message.
 * Submits manually instead of via the `action` prop, so React does not clear
 * the inputs when validation fails; pass `resetOnSuccess` for "add" forms.
 */
export function ActionForm({ action, children, className, confirm, resetOnSuccess = false }: {
  action: Action; children: ReactNode; className?: string; confirm?: string; resetOnSuccess?: boolean;
}) {
  const [state, formAction, actionPending] = useActionState(action, null);
  const [transitionPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const pending = actionPending || transitionPending;

  useEffect(() => {
    if (!state?.ok) return;
    // Lets client-side helpers inside the form (e.g. the image cropper) clear their own state.
    formRef.current?.dispatchEvent(new Event('action-success'));
    if (resetOnSuccess) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    if (confirm && !window.confirm(confirm)) return;
    // Include the clicked button's name/value (e.g. status=CONFIRMED).
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const fd = new FormData(event.currentTarget, submitter);
    startTransition(() => formAction(fd));
  };

  return (
    <form ref={formRef} onSubmit={onSubmit} className={className}>
      <PendingContext.Provider value={pending}>{children}</PendingContext.Provider>
      {state && (
        <p className={state.ok ? 'form-msg ok' : 'form-msg error'} role={state.ok ? 'status' : 'alert'}>
          {state.ok ? state.message : state.error}
        </p>
      )}
    </form>
  );
}

export function SubmitButton({ children, className = 'btn primary', name, value }: { children: ReactNode; className?: string; name?: string; value?: string }) {
  const pending = useContext(PendingContext);
  return (
    <button className={className} type="submit" disabled={pending} name={name} value={value} aria-busy={pending}>
      {children}
    </button>
  );
}
