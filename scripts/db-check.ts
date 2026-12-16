import './_env';
import { closeDb, db } from '@/lib/db';
import { REQUIRED_TABLES } from '@/lib/db-tables';

async function main() {
  const started = performance.now();
  const [info] = await db.query<{ server_time: Date; version: string }>(
    'SELECT now() AS server_time, version() AS version',
  );
  console.log(`✔ Connected in ${Math.round(performance.now() - started)} ms`);
  console.log(`  Server time: ${new Date(info.server_time).toISOString()}`);
  console.log(`  ${info.version.split(',')[0]}`);

  const rows = await db.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name`,
  );
  const existing = new Set(rows.map((r) => r.table_name));
  const missing = REQUIRED_TABLES.filter((t) => !existing.has(t));

  console.log(`\nExisting tables (${existing.size}): ${[...existing].join(', ') || '—'}`);
  if (missing.length) {
    console.log(`✖ Missing tables (${missing.length}): ${missing.join(', ')}`);
    console.log('  Run: npm run db:migrate');
    process.exitCode = 1;
  } else {
    console.log('✔ All required tables exist');
  }
}

main()
  .catch((error) => {
    console.error('✖ Database check failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
