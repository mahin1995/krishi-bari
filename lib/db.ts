/**
 * Database access for server code only (Server Components, Server Actions,
 * Route Handlers and the scripts in /scripts). Never import this from a
 * Client Component: DATABASE_URL must never reach the browser.
 *
 * Driver selection:
 *  - Neon (production / Vercel): `@neondatabase/serverless`. Plain queries go
 *    over HTTP; transactions use a short-lived WebSocket Pool.
 *  - node-postgres: used automatically when DATABASE_URL points to localhost,
 *    so local development and tests can run against a local PostgreSQL.
 */
import { neon, Pool as NeonPool } from '@neondatabase/serverless';
import type { Pool as PgPool, PoolClient } from 'pg';

export type Row = Record<string, unknown>;

/** The minimal query interface the app uses; both drivers satisfy it. */
export interface Queryable {
  query<T = Row>(text: string, params?: readonly unknown[]): Promise<T[]>;
}

/**
 * DATABASE_URL first. Fallbacks cover the Neon ↔ Vercel integration, which may add a
 * custom prefix (e.g. KRISHI_BARI_DATABASE_URL) or use POSTGRES_URL instead.
 */
export function findDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  const keys = Object.keys(env).sort();
  const pick = (suffix: string) => keys.find((k) => k.endsWith(suffix) && env[k]);
  const key = pick('_DATABASE_URL') ?? (env.POSTGRES_URL ? 'POSTGRES_URL' : pick('_POSTGRES_URL'));
  return key ? env[key] : undefined;
}

export function getDatabaseUrl(): string {
  const url = findDatabaseUrl();
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Add it to .env.local for local development, ' +
        'or to Vercel → Project → Settings → Environment Variables.',
    );
  }
  return url;
}

const isLocalUrl = (url: string) => /@(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(url);

// ---- node-postgres (local) -------------------------------------------------
const globalForPg = globalThis as unknown as { __kbPgPool?: Promise<PgPool> };

function localPool(url: string): Promise<PgPool> {
  globalForPg.__kbPgPool ??= import('pg').then(({ default: pg }) => new pg.Pool({ connectionString: url, max: 5 }));
  return globalForPg.__kbPgPool;
}

const wrapPgClient = (client: PoolClient): Queryable => ({
  async query<T>(text: string, params?: readonly unknown[]) {
    const result = await client.query(text, params ? [...params] : undefined);
    return result.rows as T[];
  },
});

// ---- Public API ------------------------------------------------------------
let neonHttp: ReturnType<typeof neon> | undefined;

/** Single-statement queries. Uses Neon's HTTP driver in production. */
export const db: Queryable = {
  async query<T>(text: string, params?: readonly unknown[]) {
    const url = getDatabaseUrl();
    if (isLocalUrl(url)) {
      const result = await (await localPool(url)).query(text, params ? [...params] : undefined);
      return result.rows as T[];
    }
    neonHttp ??= neon(url);
    return (await neonHttp.query(text, params ? [...params] : [])) as T[];
  },
};

/**
 * Tagged-template helper with Neon's semantics:
 *   await sql`INSERT INTO comments (comment) VALUES (${comment})`
 * Every interpolated value becomes a bound parameter ($1, $2, ...), never SQL text.
 */
export function sql<T = Row>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> {
  const text = strings.reduce((acc, part, i) => `${acc}$${i}${part}`);
  return db.query<T>(text, values);
}

/**
 * Runs `fn` inside BEGIN/COMMIT on one connection; rolls back on any error.
 * Neon's HTTP driver cannot run interactive transactions, so this opens a
 * WebSocket Pool for the duration of the call and closes it afterwards
 * (recommended pattern for serverless functions).
 */
export async function withTransaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
  const url = getDatabaseUrl();
  if (isLocalUrl(url)) {
    const client = await (await localPool(url)).connect();
    return runInTransaction(wrapPgClient(client), fn).finally(() => client.release());
  }
  const pool = new NeonPool({ connectionString: url });
  try {
    const client = await pool.connect();
    const tx: Queryable = {
      async query<R>(text: string, params?: readonly unknown[]) {
        const result = await client.query(text, params ? [...params] : undefined);
        return result.rows as R[];
      },
    };
    return await runInTransaction(tx, fn).finally(() => client.release());
  } finally {
    await pool.end();
  }
}

async function runInTransaction<T>(tx: Queryable, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  await tx.query('BEGIN');
  try {
    const result = await fn(tx);
    await tx.query('COMMIT');
    return result;
  } catch (error) {
    await tx.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

/** Closes the local pool so CLI scripts can exit. No-op for Neon HTTP. */
export async function closeDb(): Promise<void> {
  const pool = await globalForPg.__kbPgPool;
  globalForPg.__kbPgPool = undefined;
  await pool?.end();
}

/** NUMERIC columns arrive as strings from both drivers. */
export const num = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));
export const numOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

/** Error whose message is safe to show to the user. */
export class UserFacingError extends Error {}
