import { eq } from 'drizzle-orm';
import { requireUser } from '@/auth';
import { getDb } from '@/lib/db';
import { calls } from '@/lib/db/schema';
import { getSpeko } from '@/lib/speko';

export const runtime = 'nodejs';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  let user;
  try {
    user = await requireUser();
  } catch (res) {
    return res as Response;
  }
  const [row] = await getDb().select().from(calls).where(eq(calls.id, (await params).id));
  if (!row || row.userId !== user.id || !row.spekoCallId) return Response.json({ reason: 'not_found' }, { status: 404 });
  await getSpeko().calls.end(row.spekoCallId);
  return new Response(null, { status: 202 });
}
