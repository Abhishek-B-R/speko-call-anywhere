import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { calls, users } from './schema';
import { createTestDb } from './test-db';

const baseCall = {
  userId: 'u1',
  placeId: 'p1',
  placeName: 'Ramen Ichi',
  placePhone: '+81312345678',
  country: 'JP',
  language: 'ja-JP',
  kind: 'question' as const,
  task: 'Ask if they are open on Sunday.',
  status: 'dialing' as const,
  reservedUsd: '0.41',
};

test('a call round-trips through the database', async () => {
  const db = await createTestDb();
  await db.insert(users).values({ id: 'u1', email: 'a@example.com' });
  await db.insert(calls).values({ ...baseCall, id: 'c1', idempotencyKey: 'k1' });
  const [row] = await db.select().from(calls).where(eq(calls.id, 'c1'));
  expect(row.placeName).toBe('Ramen Ichi');
  expect(row.turns).toEqual([]);
  expect(row.steerCount).toBe(0);
});

test('the same idempotency key cannot be used twice', async () => {
  const db = await createTestDb();
  await db.insert(users).values({ id: 'u1', email: 'a@example.com' });
  await db.insert(calls).values({ ...baseCall, id: 'c1', idempotencyKey: 'k1' });
  const second = db.insert(calls).values({ ...baseCall, id: 'c2', idempotencyKey: 'k1' }).execute();
  await expect(second).rejects.toThrow();
});
