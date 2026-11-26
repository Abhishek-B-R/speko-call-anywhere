import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { calls } from '@/lib/db/schema';
import { finalizeCall, purgeOldTranscripts, verifyWebhook } from '@/lib/finalize';
import { liveDeps } from '@/lib/speko';

export const runtime = 'nodejs';

/** Speko workspace webhook: subscribe it to call.status and call.report. */
export async function POST(req: Request): Promise<Response> {
  const body = await req.text();
  if (!verifyWebhook(process.env.SPEKO_WEBHOOK_SECRET ?? '', req.headers, body)) {
    return new Response('invalid signature', { status: 401 });
  }
  const event = JSON.parse(body) as Record<string, unknown> & { data?: Record<string, unknown> };
  // shortcut: payload field names taken from the docs' prose; confirm on the first real delivery.
  const spekoCallId = [event.session_id, event.call_id, event.data?.session_id, event.data?.call_id].find(
    (v): v is string => typeof v === 'string',
  );
  if (!spekoCallId) return new Response(null, { status: 204 });
  const db = getDb();
  const [row] = await db.select({ id: calls.id }).from(calls).where(eq(calls.spekoCallId, spekoCallId));
  if (row) await finalizeCall(db, liveDeps(), row.id);
  await purgeOldTranscripts(db);
  return new Response(null, { status: 204 });
}
