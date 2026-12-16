/**
 * Runs before `next build` (see package.json "build"), so every deploy:
 *   1. applies db/schema.sql — idempotent (CREATE ... IF NOT EXISTS), safe every time;
 *   2. runs each one-time migration that is not yet in schema_migrations, then records it.
 *      Later deploys skip it, so e.g. the admin seed runs only on the first deploy.
 * Everything runs in one transaction under an advisory lock, so two deploys
 * building at the same time cannot run a migration twice.
 * Without DATABASE_URL (e.g. a local build with no database) it skips with a notice.
 */
import './_env';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { closeDb, findDatabaseUrl, withTransaction, type Queryable } from '@/lib/db';
import { readCategoriesFromJson, readDeliveryZonesFromJson, readProductsFromJson } from '@/lib/product-json';
import { upsertCatalog } from '@/lib/product-repo';

interface Migration { name: string; run: (tx: Queryable) => Promise<unknown> }

const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations');

const migrations: Migration[] = [
  ...readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .map((file) => ({ name: file.replace(/\.sql$/, ''), run: (tx: Queryable) => tx.query(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')) })),
  {
    // First deploy: load the catalog from data/*.json (same as `npm run db:seed`).
    name: '002_seed_catalog',
    run: async (tx: Queryable) => {
      const [categories, products, zones] = await Promise.all([readCategoriesFromJson(), readProductsFromJson(), readDeliveryZonesFromJson()]);
      await upsertCatalog(tx, { categories, products, zones });
    },
  },
].sort((a, b) => a.name.localeCompare(b.name));

async function main() {
  if (!findDatabaseUrl()) {
    console.log('ℹ deploy-migrate: DATABASE_URL not set, skipping database migrations');
    return;
  }
  const ran = await withTransaction(async (tx) => {
    await tx.query(`SELECT pg_advisory_xact_lock(hashtext('krishi-bari:deploy-migrate'))`);
    await tx.query(readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8'));
    const applied = new Set((await tx.query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name));
    const pending = migrations.filter((m) => !applied.has(m.name));
    for (const m of pending) {
      await m.run(tx);
      await tx.query('INSERT INTO schema_migrations (name) VALUES ($1)', [m.name]);
    }
    return pending.map((m) => m.name);
  });
  console.log(`✔ deploy-migrate: schema up to date; ${ran.length ? `ran ${ran.join(', ')}` : 'no pending migrations'}`);
}

main()
  .catch((error) => {
    // Fail the build: deploying code whose database migration failed would break at runtime.
    console.error('✖ deploy-migrate failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
