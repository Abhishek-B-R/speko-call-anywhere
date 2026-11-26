import { getDb } from '@/lib/db';
import { purgeOldTranscripts, sweepStaleCalls } from '@/lib/finalize';
import { liveDeps } from '@/lib/speko';

export const runtime = 'nodejs';

/** Vercel Cron: finalizes calls no webhook or page ever closed, and purges old transcripts. */
export async function GET(req: Request): Promise<Response> {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response(null, { status: 401 });
  }
  const db = getDb();
  await sweepStaleCalls(db, liveDeps());
  await purgeOldTranscripts(db);
  return new Response(null, { status: 204 });
}
