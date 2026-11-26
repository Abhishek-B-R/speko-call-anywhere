import { requireUser } from '@/auth';
import { getDb } from '@/lib/db';
import { checkGoal } from '@/lib/goal';
import { getPlace } from '@/lib/places';
import { parseCallRequest, placeCall } from '@/lib/place-call';
import { getSpeko } from '@/lib/speko';

export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  let user;
  try {
    user = await requireUser();
  } catch (res) {
    return res as Response;
  }
  const parsed = parseCallRequest(await req.json().catch(() => null));
  if (!parsed || parsed.kind === 'cancel') return Response.json({ reason: 'bad_request' }, { status: 400 });
  const { status, body } = await placeCall(
    { db: getDb(), getPlace, checkGoal, dial: (p) => getSpeko().voice.dial(p) },
    user,
    parsed,
  );
  return Response.json(body, { status });
}
