import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { ZodError } from 'zod';
import { requireAdmin } from '@/lib/auth/session';
import { UserFacingError } from '@/lib/db';

export type ActionState = { ok: true; message: string } | { ok: false; error: string } | null;

const PG_MESSAGES: Record<string, string> = {
  '23505': 'That value is already used (must be unique).',
  '23503': 'This record is still referenced by other data, so it cannot be removed. Deactivate it instead.',
  '23514': 'A value is out of the allowed range.',
};

/** Wraps every admin Server Action: auth check, validation and DB errors -> friendly message. */
export async function adminAction(run: () => Promise<string | void>): Promise<ActionState> {
  await requireAdmin();
  try {
    const message = await run();
    return { ok: true, message: message ?? 'Saved' };
  } catch (error) {
    unstable_rethrow(error); // let redirect()/notFound() through
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      return { ok: false, error: `${issue.path.join('.') || 'Input'}: ${issue.message}` };
    }
    if (error instanceof UserFacingError) return { ok: false, error: error.message };
    const code = (error as { code?: string }).code;
    if (code && PG_MESSAGES[code]) return { ok: false, error: PG_MESSAGES[code] };
    console.error('[admin] action failed', error);
    return { ok: false, error: 'Something went wrong. Please try again.' };
  }
}
