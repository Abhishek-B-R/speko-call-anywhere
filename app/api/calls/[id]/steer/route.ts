import { requireUser } from '@/auth';
import { getDb } from '@/lib/db';
import { checkSteer } from '@/lib/goal';
import { steerCall } from '@/lib/live';
import { liveDeps } from '@/lib/speko';

export const runtime = 'nodejs';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  let user;
  try {
    user = await requireUser();
  } catch (res) {
    return res as Response;
  }
  const body = (await req.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) return Response.json({ reason: 'Type an instruction first.' }, { status: 400 });
  const res = await steerCall(getDb(), { ...liveDeps(), checkSteer }, (await params).id, user.id, text);
  return res.ok ? new Response(null, { status: 202 }) : Response.json({ reason: res.reason }, { status: 400 });
}
