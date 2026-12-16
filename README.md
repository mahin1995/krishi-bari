# Krishi Bari

Next.js (App Router, TypeScript) storefront + admin panel on Neon PostgreSQL.

## Environment variables

| Name | Where | Notes |
|---|---|---|
| `DATABASE_URL` | `.env.local`, Vercel | Neon connection string. A `localhost` URL uses node-postgres instead (local dev). |
| `SESSION_SECRET` | `.env.local`, Vercel | Random, ≥ 32 chars: `openssl rand -hex 32` |
| `BLOB_READ_WRITE_TOKEN` | Vercel | Needed for admin image uploads on Vercel (Storage → Blob). Locally images go to `./uploads`. |

## Database

```bash
npm run db:migrate   # apply db/schema.sql + pending one-time migrations (also runs on every `npm run build`)
npm run db:seed      # upsert data/*.json into the DB (idempotent; never overwrites stock)
npm run db:check     # connection, server time, existing / missing tables
npm run admin:dummy     # dummy login: admin@krishibari.local / admin12345 (random password on Neon)
npm run admin:create -- admin@example.com 'a-long-password'
npm run db:export    # DB -> data/products/*.json backup
npm run test:db      # business-rule tests — LOCAL database only, it truncates orders
```

Health check: `GET /api/health/db` → `{ status, serverTime, latencyMs, error? }`.

## How data flows

- **Storefront** reads products, categories and delivery zones from the DB (`lib/products.ts`).
  If the DB is down, not migrated or empty, it falls back to `data/` and logs a warning.
  Pages are cached for 5 minutes and refreshed immediately after admin edits.
- **JSON backup**: `data/products/<slug>.json` + `index.json`, `data/categories.json`,
  `data/delivery-zones.json`. Admin edits re-export them automatically in local dev;
  on Vercel (read-only filesystem) run `npm run db:export` locally and commit.
- **Orders**: checkout creates a `PENDING` order with prices taken from the DB.
  `PENDING → CONFIRMED → SHIPPED → DELIVERED`, `PENDING/CONFIRMED → CANCELLED`.
  Stock is deducted atomically on `CONFIRMED`, restored on cancel, and every
  change is written to `stock_movements`.
- **Reports** count only `DELIVERED` orders (Asia/Dhaka days). Revenue = product
  sales; delivery charges are excluded from profit.

## Admin

`/admin` — protected by `proxy.ts` plus a server-side check in every page and action.

## Deploy migrations (run once)

`npm run build` first runs `scripts/deploy-migrate.ts` (skipped when `DATABASE_URL` is unset):

1. Applies `db/schema.sql` (idempotent `CREATE ... IF NOT EXISTS`).
2. Runs each pending migration exactly once and records it in `schema_migrations`:
   - `db/migrations/001_seed_admin.sql` — first admin (`admin@krishibari.local`), `ON CONFLICT DO NOTHING`.
   - `002_seed_catalog` — imports `data/products/*.json` into the DB.

Everything runs in one transaction under an advisory lock, so concurrent builds are safe and a failure
rolls back and fails the build. On Vercel, `DATABASE_URL` must be available to the **build** step.
Add new one-time SQL as `db/migrations/NNN_name.sql`; never edit one that has already run.
