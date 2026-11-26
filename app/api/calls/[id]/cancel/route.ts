import { requireUser } from '@/auth';
import { getDb } from '@/lib/db';
import { checkGoal } from '@/lib/goal';
import { getPlace } from '@/lib/places';
import { placeCall } from '@/lib/place-call';
import { getSpeko } from '@/lib/speko';

export const runtime = 'nodejs';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  let user;
  try {
    user = await requireUser();
  } catch (res) {
    return res as Response;
  }
  const { status, body } = await placeCall(
    { db: getDb(), getPlace, checkGoal, dial: (p) => getSpeko().voice.dial(p) },
    user,
    { kind: 'cancel', parentCallId: (await params).id },
  );
  return Response.json(body, { status });
}
