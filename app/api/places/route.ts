import { requireUser } from '@/auth';
import { isAdmin } from '@/lib/admin';
import { getDb } from '@/lib/db';
import { precheckUser } from '@/lib/limits';
import { searchPlaces } from '@/lib/places';

export const runtime = 'nodejs';

export async function GET(req: Request): Promise<Response> {
  let user;
  try {
    user = await requireUser();
  } catch (res) {
    return res as Response;
  }
  // Places search is paid: only people who can still place a call may search.
  const blocked = await precheckUser(getDb(), { userId: user.id, isAdmin: isAdmin(user.email) });
  if (blocked) return Response.json({ reason: blocked }, { status: blocked === 'disabled' ? 503 : 429 });
  const q = new URL(req.url).searchParams.get('q')?.trim().slice(0, 120);
  if (!q) return Response.json([]);
  try {
    return Response.json(await searchPlaces(q));
  } catch {
    return Response.json({ reason: 'search_down' }, { status: 503 });
  }
}
