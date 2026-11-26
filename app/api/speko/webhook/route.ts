import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { calls } from '@/lib/db/schema';
import { finalizeCall, findCallRef, purgeOldTranscripts, sweepStaleCalls, verifyWebhook } from '@/lib/finalize';
import { liveDeps } from '@/lib/speko';

export const runtime = 'nodejs';

/** Speko workspace webhook: subscribe it to call.status and call.report. */
export async function POST(req: Request): Promise<Response> {
  const body = await req.text();
  if (!verifyWebhook(process.env.SPEKO_WEBHOOK_SECRET ?? '', req.headers, body)) {
    return new Response('invalid signature', { status: 401 });
  }
  const { spekoCallId, callId } = findCallRef(JSON.parse(body) as Record<string, unknown>);
  const db = getDb();
  const deps = liveDeps();
  const [row] = callId
    ? await db.select().from(calls).where(eq(calls.id, callId))
    : spekoCallId
      ? await db.select().from(calls).where(eq(calls.spekoCallId, spekoCallId))
      : [];
  if (row) {
    // The webhook can beat placeCall's write of the Speko id.
    if (!row.spekoCallId && spekoCallId) await db.update(calls).set({ spekoCallId }).where(eq(calls.id, row.id));
    await finalizeCall(db, deps, row.id);
  }
  await sweepStaleCalls(db, deps);
  await purgeOldTranscripts(db);
  return new Response(null, { status: 204 });
}
