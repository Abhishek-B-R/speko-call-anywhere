import { beforeEach, expect, test } from 'bun:test';
import { blocklist, calls } from './db/schema';
import { createTestDb } from './db/test-db';
import { reserveCall, settleCall, worstCaseUsd, type NewCall } from './limits';

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
const NOW = new Date('2026-12-01T10:00:00Z');
const YESTERDAY = new Date('2026-11-30T10:00:00Z');

beforeEach(async () => {
  db = await createTestDb();
  process.env.CALLS_ENABLED = 'true';
  process.env.DAILY_SPEND_CAP_USD = '20';
});

let n = 0;
const call = (over: Partial<NewCall> = {}): NewCall => ({
  userId: 'u1',
  placeId: 'p1',
  placeName: 'Ramen Ichi',
  placePhone: '+81312345678',
  country: 'JP',
  language: 'ja-JP',
  kind: 'question',
  task: 'Ask if they are open on Sunday.',
  idempotencyKey: `k${++n}`,
  ...over,
});
const reserve = (c: NewCall, isAdmin = false, now = NOW) => reserveCall(db, { call: c, isAdmin, now });

test('worst case for a Japan question: 150 s billed as 3 minutes', () => {
  expect(worstCaseUsd('question', 'JP')).toBeCloseTo(3 * (0.0893 + 0.09), 6);
  expect(worstCaseUsd('booking', 'JP')).toBeCloseTo(4 * (0.0893 + 0.09), 6);
});

test('kill switch stops every call', async () => {
  process.env.CALLS_ENABLED = 'false';
  expect(await reserve(call())).toEqual({ ok: false, reason: 'disabled' });
});

test('blocklisted numbers are never called, even by admins', async () => {
  await db.insert(blocklist).values({ phone: '+81312345678', reason: 'opt_out' });
  expect(await reserve(call(), true)).toEqual({ ok: false, reason: 'blocklisted' });
});

test('one call per user per day', async () => {
  expect((await reserve(call())).ok).toBe(true);
  expect(await reserve(call({ placeId: 'p2', placePhone: '+81399999999' }))).toEqual({ ok: false, reason: 'user_daily' });
});

test('three calls per user in total', async () => {
  for (let d = 1; d <= 3; d++) {
    const day = new Date(Date.UTC(2026, 10, 25 + d, 9));
    expect((await reserve(call({ placeId: `p${d}`, placePhone: `+8131111111${d}` }), false, day)).ok).toBe(true);
  }
  expect(await reserve(call({ placeId: 'p9', placePhone: '+81322222229' }))).toEqual({ ok: false, reason: 'user_total' });
});

test('a user calls the same business only once', async () => {
  expect((await reserve(call(), false, YESTERDAY)).ok).toBe(true);
  expect(await reserve(call())).toEqual({ ok: false, reason: 'user_same_business' });
});

test('three calls per business per day across users', async () => {
  for (const u of ['a', 'b', 'c']) expect((await reserve(call({ userId: u }))).ok).toBe(true);
  expect(await reserve(call({ userId: 'd' }))).toEqual({ ok: false, reason: 'business_daily' });
});

test('admins skip user limits but not the business limit or the cap', async () => {
  expect((await reserve(call(), true)).ok).toBe(true);
  expect((await reserve(call(), true)).ok).toBe(true);
  expect((await reserve(call(), true)).ok).toBe(true);
  expect(await reserve(call(), true)).toEqual({ ok: false, reason: 'business_daily' });
});

test('a cancel call for your own booking skips user and business limits', async () => {
  const first = await reserve(call({ kind: 'booking' }));
  if (!first.ok) throw new Error('setup');
  await db.update(calls).set({ outcome: 'booked' });
  for (const u of ['b', 'c']) await reserve(call({ userId: u }));
  const cancel = await reserve(call({ kind: 'cancel', parentCallId: first.callId }));
  expect(cancel.ok).toBe(true);
});

test('a cancel call needs your own booked parent call', async () => {
  const first = await reserve(call({ kind: 'booking' }));
  if (!first.ok) throw new Error('setup');
  // not booked yet
  expect(await reserve(call({ kind: 'cancel', parentCallId: first.callId }))).toEqual({ ok: false, reason: 'not_cancellable' });
  await db.update(calls).set({ outcome: 'booked' });
  // someone else's booking
  expect(await reserve(call({ userId: 'x', kind: 'cancel', parentCallId: first.callId }))).toEqual({
    ok: false,
    reason: 'not_cancellable',
  });
});

test('the daily spend cap fills the lines', async () => {
  process.env.DAILY_SPEND_CAP_USD = '1.2';
  for (const u of ['a', 'b']) expect((await reserve(call({ userId: u }), true)).ok).toBe(true);
  expect(await reserve(call({ userId: 'c', placePhone: '+81300000000' }), true)).toEqual({
    ok: false,
    reason: 'lines_full',
    retryAt: '2026-12-02T00:00:00.000Z',
  });
});

test('settled cost replaces the reservation in the daily total', async () => {
  process.env.DAILY_SPEND_CAP_USD = '1.2';
  const a = await reserve(call({ userId: 'a' }), true);
  const b = await reserve(call({ userId: 'b' }), true);
  if (!a.ok || !b.ok) throw new Error('setup');
  await settleCall(db, a.callId, 0.05);
  expect((await reserve(call({ userId: 'c' }), true)).ok).toBe(true);
});

test('parallel reservations never overshoot the cap', async () => {
  process.env.DAILY_SPEND_CAP_USD = '1.2';
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) => reserve(call({ userId: `u${i}`, placePhone: `+8131234560${i}` }), true)),
  );
  expect(results.filter((r) => r.ok)).toHaveLength(2);
});

test('the same idempotency key returns the same call instead of a new one', async () => {
  const c = call();
  const [a, b] = await Promise.all([reserve(c), reserve(c)]);
  if (!a.ok || !b.ok) throw new Error('both should succeed');
  expect(a.callId).toBe(b.callId);
  expect([a.existing, b.existing].sort()).toEqual([false, true]);
});
