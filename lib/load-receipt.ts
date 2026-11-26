import { eq } from 'drizzle-orm';
import { getDb } from './db';
import { calls } from './db/schema';
import { toReceiptView, type ReceiptView } from './receipt';

export async function loadReceipt(id: string, viewerId: string | null): Promise<ReceiptView | null> {
  const [row] = await getDb().select().from(calls).where(eq(calls.id, id));
  return row && row.status === 'ended' ? toReceiptView(row, viewerId) : null;
}
