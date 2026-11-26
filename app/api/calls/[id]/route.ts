import { eq } from 'drizzle-orm';
import { requireUser } from '@/auth';
import { getDb } from '@/lib/db';
import { calls } from '@/lib/db/schema';
import { finalizeCall } from '@/lib/finalize';
import { refreshCall } from '@/lib/live';
import { liveDeps } from '@/lib/speko';

export const runtime = 'nodejs';

/** Polled by the live call page every 1.5 s. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  let user;
  try {
    user = await requireUser();
  } catch (res) {
    return res as Response;
  }
  const { id } = await params;
  const db = getDb();
  const [row] = await db.select({ userId: calls.userId }).from(calls).where(eq(calls.id, id));
  if (!row || row.userId !== user.id) return Response.json({ reason: 'not_found' }, { status: 404 });
  const deps = liveDeps();
  let view = await refreshCall(db, deps, id);
  if (view.status === 'ended' && !view.outcome) {
    await finalizeCall(db, deps, id);
    view = await refreshCall(db, deps, id);
  }
  return Response.json(view);
}
