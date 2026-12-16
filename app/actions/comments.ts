'use server';

import { z } from 'zod';
import { sql } from '@/lib/db';

const CommentSchema = z.string().trim().min(1, 'Comment is required').max(1000, 'Comment is too long (max 1000)');

export type CommentResult = { ok: true } | { ok: false; error: string };

/**
 * With @neondatabase/serverless v1+, `sql('...', [params])` throws; use the
 * tagged template (below) or `sql.query(text, params)` instead.
 */
export async function createComment(formData: FormData): Promise<CommentResult> {
  const parsed = CommentSchema.safeParse(formData.get('comment'));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  try {
    await sql`INSERT INTO comments (comment) VALUES (${parsed.data})`;
    return { ok: true };
  } catch (error) {
    console.error('createComment failed', error);
    return { ok: false, error: 'Could not save the comment. Please try again.' };
  }
}
