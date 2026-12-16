/**
 * Creates (or resets) a dummy admin so you can log in to /admin.
 *   npm run admin:dummy
 *
 * - Local database (localhost): admin@krishibari.local / admin12345
 * - Any other database (e.g. Neon): a random password is generated and printed,
 *   because this repository is public and a fixed password would let anyone in.
 * Override with ADMIN_EMAIL / ADMIN_PASSWORD environment variables.
 */
import './_env';
import { randomBytes } from 'node:crypto';
import { hashPassword } from '@/lib/auth/password';
import { closeDb, db, getDatabaseUrl } from '@/lib/db';

const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(getDatabaseUrl());

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? 'admin@krishibari.local').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? (isLocal ? 'admin12345' : randomBytes(12).toString('base64url'));
  if (password.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters');

  await db.query(
    `INSERT INTO admin_users (email, password_hash) VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [email, await hashPassword(password)],
  );

  console.log('✔ Dummy admin ready\n');
  console.log(`  URL:      /admin/login`);
  console.log(`  Email:    ${email}`);
  console.log(`  Password: ${password}\n`);
  if (!isLocal && !process.env.ADMIN_PASSWORD) {
    console.log('  (Random password for a non-local database — save it now; run again to reset it.)');
  }
}

main()
  .catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error('✖', message);
    if (/admin_users.*does not exist/.test(message)) console.error('  Run `npm run db:migrate` first.');
    process.exitCode = 1;
  })
  .finally(closeDb);
