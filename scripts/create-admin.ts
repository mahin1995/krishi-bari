/**
 * Creates or updates an admin user.
 *   npx tsx scripts/create-admin.ts admin@example.com 'a-strong-password'
 */
import './_env';
import { z } from 'zod';
import { hashPassword } from '@/lib/auth/password';
import { closeDb, db } from '@/lib/db';

async function main() {
  const [email, password] = process.argv.slice(2);
  const parsed = z.object({ email: z.email(), password: z.string().min(10, 'Password must be at least 10 characters') })
    .safeParse({ email: email?.trim().toLowerCase(), password });
  if (!parsed.success) {
    console.error('Usage: npx tsx scripts/create-admin.ts <email> <password>\n' + parsed.error.issues.map((i) => '  ' + i.message).join('\n'));
    process.exitCode = 1;
    return;
  }
  await db.query(
    `INSERT INTO admin_users (email, password_hash) VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [parsed.data.email, await hashPassword(parsed.data.password)],
  );
  console.log(`✔ Admin ${parsed.data.email} saved`);
}

main()
  .catch((error) => {
    console.error('✖', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
