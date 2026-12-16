import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const started = performance.now();
  try {
    const [row] = await db.query<{ ok: number; server_time: Date }>('SELECT 1 AS ok, now() AS server_time');
    return Response.json(
      { status: 'ok', serverTime: new Date(row.server_time).toISOString(), latencyMs: Math.round(performance.now() - started) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    // Never echo the connection string back.
    const message = error instanceof Error ? error.message.replace(/postgres(ql)?:\/\/\S+/g, '[redacted]') : 'Unknown error';
    return Response.json(
      { status: 'error', serverTime: null, latencyMs: Math.round(performance.now() - started), error: message },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
