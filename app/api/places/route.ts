import { requireUser } from '@/auth';
import { searchPlaces } from '@/lib/places';

export const runtime = 'nodejs';

export async function GET(req: Request): Promise<Response> {
  try {
    await requireUser();
  } catch (res) {
    return res as Response;
  }
  const q = new URL(req.url).searchParams.get('q')?.trim().slice(0, 120);
  if (!q) return Response.json([]);
  return Response.json(await searchPlaces(q));
}
