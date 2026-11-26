import { beforeEach, expect, mock, test } from 'bun:test';
import { calls } from './db/schema';
import { createTestDb } from './db/test-db';
import type { Place } from './eligibility';
import { placeCall, type PlaceCallDeps } from './place-call';

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
const NOW = new Date('2026-12-01T10:00:00Z');
const ramen: Place = {
  id: 'p1',
  name: 'Ramen Ichi',
  phone: '+81 3-1234-5678',
  types: ['restaurant'],
  openNow: true,
  address: 'Tokyo',
};

beforeEach(async () => {
  db = await createTestDb();
  process.env.CALLS_ENABLED = 'true';
  process.env.DAILY_SPEND_CAP_USD = '20';
});

function deps(over: Partial<PlaceCallDeps> = {}) {
  let n = 0;
  const dial = mock(async () => {
    await Bun.sleep(20);
    return { sessionId: `spk_${++n}` };
  });
  return {
    dial,
    d: {
      db,
      getPlace: async (id: string) => ({ ...ramen, id }),
      checkGoal: async () => ({ ok: true as const, task: 'Ask about vegan ramen.' }),
      dial,
      now: () => NOW,
      ...over,
    } satisfies PlaceCallDeps,
  };
}

const user = { id: 'u1', email: 'a@example.com' };
const input = { kind: 'question' as const, placeId: 'p1', goal: 'vegan ramen?' };

test('happy path dials once and stores the Speko id', async () => {
  const { d, dial } = deps();
  const res = await placeCall(d, user, input);
  expect(res.status).toBe(200);
  expect(dial).toHaveBeenCalledTimes(1);
  const [row] = await db.select().from(calls);
  expect(row).toMatchObject({ spekoCallId: 'spk_1', status: 'dialing', task: 'Ask about vegan ramen.', language: 'ja-JP' });
  expect(res.body).toEqual({ callId: row.id });
});

test('an ineligible place is refused with its reason', async () => {
  const { d, dial } = deps({ getPlace: async () => ({ ...ramen, openNow: false }) });
  expect(await placeCall(d, user, input)).toEqual({ status: 400, body: { reason: 'closed' } });
  expect(dial).not.toHaveBeenCalled();
});

test('an unknown place is refused', async () => {
  const { d } = deps({ getPlace: async () => null });
  expect(await placeCall(d, user, input)).toEqual({ status: 400, body: { reason: 'unknown_place' } });
});

test('a refused goal never dials', async () => {
  const { d, dial } = deps({ checkGoal: async () => ({ ok: false as const, reason: 'Prank.' }) });
  expect(await placeCall(d, user, input)).toEqual({ status: 400, body: { reason: 'Prank.' } });
  expect(dial).not.toHaveBeenCalled();
});

test('a limit returns 429', async () => {
  const { d } = deps();
  await placeCall(d, user, input);
  const res = await placeCall(d, user, { ...input, placeId: 'p2' });
  expect(res).toEqual({ status: 429, body: { reason: 'user_daily' } });
});

test('the kill switch returns 503', async () => {
  process.env.CALLS_ENABLED = 'false';
  const { d } = deps();
  expect(await placeCall(d, user, input)).toEqual({ status: 503, body: { reason: 'disabled' } });
});

test('two identical requests at once dial once and share the call id', async () => {
  const { d, dial } = deps();
  const [a, b] = await Promise.all([placeCall(d, user, input), placeCall(d, user, input)]);
  expect(dial).toHaveBeenCalledTimes(1);
  expect(a.body).toEqual(b.body);
});

test('a failed dial releases the reservation', async () => {
  const { d } = deps({ dial: async () => Promise.reject(new Error('carrier down')) });
  expect(await placeCall(d, user, input)).toEqual({ status: 502, body: { reason: 'dial_failed' } });
  expect(await db.select().from(calls)).toHaveLength(0);
});

test('a cancel call is built from the booked parent, without the goal check', async () => {
  const goal = mock(async () => ({ ok: true as const, task: 'x' }));
  const { d, dial } = deps({ checkGoal: goal });
  const first = await placeCall(d, user, { kind: 'booking', placeId: 'p1', goal: 'table for 2' });
  const parentId = (first.body as { callId: string }).callId;
  await db.update(calls).set({ outcome: 'booked', details: { name: 'Abhi', date: '2026-12-05', time: '19:00', partySize: 2 } });
  const res = await placeCall(d, user, { kind: 'cancel', parentCallId: parentId });
  expect(res.status).toBe(200);
  expect(goal).toHaveBeenCalledTimes(1);
  expect(dial).toHaveBeenCalledTimes(2);
  const cancelRow = (await db.select().from(calls)).find((c) => c.kind === 'cancel');
  expect(cancelRow?.task).toBe('Cancel the booking for Abhi on 2026-12-05 at 19:00 for 2 people. Apologize for the change.');
});

test('request bodies are validated at the boundary', async () => {
  const { parseCallRequest } = await import('./place-call');
  expect(parseCallRequest({ kind: 'question', placeId: 'p1', goal: ' vegan? ' })).toEqual({ kind: 'question', placeId: 'p1', goal: 'vegan?' });
  expect(parseCallRequest({ kind: 'question', placeId: 'p1', goal: 'x'.repeat(501) })).toBeNull();
  expect(parseCallRequest({ kind: 'call_anyone', placeId: 'p1', goal: 'hi' })).toBeNull();
  expect(parseCallRequest({ kind: 'booking', placeId: 'p1', goal: 'table', booking: { name: 'A', date: 'Fri', time: '7pm', partySize: 0 } })).toBeNull();
  expect(parseCallRequest({ kind: 'booking', placeId: 'p1', goal: 'table', booking: { name: 'A', date: 'Fri', time: '7pm', partySize: '2', callerPhone: '' } })).toEqual({
    kind: 'booking', placeId: 'p1', goal: 'table', booking: { name: 'A', date: 'Fri', time: '7pm', partySize: 2 },
  });
  expect(parseCallRequest({ kind: 'cancel', parentCallId: 'c1' })).toEqual({ kind: 'cancel', parentCallId: 'c1' });
  expect(parseCallRequest('nope')).toBeNull();
});
