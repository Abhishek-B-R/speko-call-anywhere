import { eq } from 'drizzle-orm';
import { requireUser } from '@/auth';
import { isAdmin } from '@/lib/admin';
import { getDb } from '@/lib/db';
import { blocklist, calls } from '@/lib/db/schema';
import { toE164 } from '@/lib/eligibility';
import { getSpeko } from '@/lib/speko';

export const runtime = 'nodejs';

type Action = { action: 'end'; callId: string } | { action: 'block' | 'unblock'; phone: string };

export async function POST(req: Request): Promise<Response> {
  let user;
  try {
    user = await requireUser();
  } catch (res) {
    return res as Response;
  }
  if (!isAdmin(user.email)) return new Response(null, { status: 404 });
  const a = (await req.json().catch(() => null)) as Action | null;
  const db = getDb();
  if (a?.action === 'end' && typeof a.callId === 'string') {
    const [row] = await db.select().from(calls).where(eq(calls.id, a.callId));
    if (row?.spekoCallId) await getSpeko().calls.end(row.spekoCallId);
    return new Response(null, { status: 204 });
  }
  if ((a?.action === 'block' || a?.action === 'unblock') && typeof a.phone === 'string') {
    const phone = toE164(a.phone)?.e164;
    if (!phone) return Response.json({ reason: 'bad_phone' }, { status: 400 });
    if (a.action === 'block') await db.insert(blocklist).values({ phone, reason: 'admin' }).onConflictDoNothing();
    else await db.delete(blocklist).where(eq(blocklist.phone, phone));
    return new Response(null, { status: 204 });
  }
  return Response.json({ reason: 'bad_request' }, { status: 400 });
}
