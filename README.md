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

`/admin` (Bangla UI) — protected by `proxy.ts` plus a server-side sign-in and role check in every page and action.

| Role | Can do |
|---|---|
| OWNER (মালিক) | everything, incl. users & roles and month close/reopen |
| MANAGER (ম্যানেজার) | orders, products, stock, purchases, production, expenses, reports |
| STAFF (স্টাফ) | orders only (view, change status); no costs or profit |

At least one active OWNER must always remain. Users are deactivated, never deleted.

### Stock and cost

- Stock goes **up** by a purchase (bought in) or an in-house production entry, **down** when an order is confirmed.
- Average cost = weighted average of everything in stock; sales don't change it.
- **In-house production (monthly pool):** a production entry adds stock at an *estimated* unit cost
  (last closed month's actual, else the current average). Actual production costs are entered by
  category during the month; cost without a product is shared by produced qty.
  `production adjustment = actual production cost − estimated value added to stock` is charged to the period,
  so `net profit = revenue − COGS − production adjustment − other expenses`.
- **Soft delete:** wrong purchases, production entries/costs and expenses are marked deleted with a
  reason and user; stock and average cost are reversed exactly. Not possible once that stock was sold.
- **Month close (OWNER):** only for finished months. Locks every entry dated in the month
  (advisory lock, so nothing slips in during the close), fixes each product's actual unit cost
  (next month's estimate) and stores a snapshot. Reopen to correct, then close again.

## Deploy migrations (run once)

`npm run build` first runs `scripts/deploy-migrate.ts` (skipped when `DATABASE_URL` is unset):

1. Applies `db/schema.sql` (idempotent `CREATE ... IF NOT EXISTS`).
2. Runs each pending migration exactly once and records it in `schema_migrations`:
   - `db/migrations/001_seed_admin.sql` — first admin (`admin@krishibari.local`), `ON CONFLICT DO NOTHING`.
   - `002_seed_catalog` — imports `data/products/*.json` into the DB.

Everything runs in one transaction under an advisory lock, so concurrent builds are safe and a failure
rolls back and fails the build. On Vercel, `DATABASE_URL` must be available to the **build** step.
Add new one-time SQL as `db/migrations/NNN_name.sql`; never edit one that has already run.

## Branches and environments

```
feature/*  ──PR──▶  dev  ──PR──▶  stage  ──PR──▶  main
                    (development)   (testing)       (production)
```

| Branch | Purpose | Vercel |
|---|---|---|
| `dev` | integration of finished work | Preview deployment (use a dev database) |
| `stage` | release candidate, tested like production | Preview deployment (use a staging database) |
| `main` | production | Production deployment |

- Work on a short-lived branch from `dev` and open the PR into `dev`.
- Promote by PR only: `dev → stage`, then `stage → main`. No direct pushes to `stage` or `main`.
- Hotfix: branch from `main`, PR into `main`, then merge `main` back into `stage` and `dev`.
- Give each environment its own database (Neon branch) via Vercel environment variables scoped to the
  branch (Settings → Environment Variables → Preview → branch `dev` / `stage`), so testing never touches
  production data. Build-time migrations then run against that environment's database.
