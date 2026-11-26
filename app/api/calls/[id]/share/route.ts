import { and, eq } from 'drizzle-orm';
import { requireUser } from '@/auth';
import { getDb } from '@/lib/db';
import { calls } from '@/lib/db/schema';

export const runtime = 'nodejs';

/** The owner chooses whether the transcript shows on the public receipt. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  let user;
  try {
    user = await requireUser();
  } catch (res) {
    return res as Response;
  }
  const { share } = ((await req.json().catch(() => ({}))) ?? {}) as { share?: unknown };
  const updated = await getDb()
    .update(calls)
    .set({ shareTranscript: share === true })
    .where(and(eq(calls.id, (await params).id), eq(calls.userId, user.id)))
    .returning({ id: calls.id });
  return updated.length ? new Response(null, { status: 204 }) : Response.json({ reason: 'not_found' }, { status: 404 });
}
