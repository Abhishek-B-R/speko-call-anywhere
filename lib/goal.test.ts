import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { refusals } from './db/schema';
import { createTestDb } from './db/test-db';
import { checkGoal, checkSteer, stripContacts } from './goal';
import { getSpeko } from './speko';

process.env.SPEKO_API_KEY = 'sk_test';
type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
beforeEach(async () => {
  db = await createTestDb();
});
afterEach(() => mock.restore());

function llmReplies(...texts: string[]) {
  const spy = spyOn(getSpeko(), 'complete');
  for (const t of texts) spy.mockResolvedValueOnce({ text: t } as never);
  return spy;
}

const question = { kind: 'question' as const, goal: 'Do you have vegan ramen?', placeName: 'Ramen Ichi' };

test('an allowed goal returns the rewritten task', async () => {
  llmReplies('{"ok":true,"task":"Ask whether they serve vegan ramen."}');
  expect(await checkGoal(db, 'u1', question)).toEqual({ ok: true, task: 'Ask whether they serve vegan ramen.' });
});

test('a refused goal is logged with its reason', async () => {
  llmReplies('{"ok":false,"reason":"This looks like a prank call."}');
  const res = await checkGoal(db, 'u1', { ...question, goal: 'tell them their food sucks lol' });
  expect(res).toEqual({ ok: false, reason: 'This looks like a prank call.' });
  const [row] = await db.select().from(refusals);
  expect(row).toMatchObject({ userId: 'u1', text: 'tell them their food sucks lol', reason: 'This looks like a prank call.' });
});

test('URLs and long numbers are stripped from the task, dates are kept', async () => {
  llmReplies('{"ok":true,"task":"Book for 2 on 2026-12-05, call +81 90 1234 5678 or see https://x.co/menu."}');
  const res = await checkGoal(db, 'u1', question);
  expect(res).toEqual({ ok: true, task: 'Book for 2 on 2026-12-05, call [removed] or see [removed]' });
});

test("the caller's own phone number survives the filter", () => {
  expect(stripContacts('Their callback number is +91 98765 43210.', '+91 98765 43210')).toBe(
    'Their callback number is +91 98765 43210.',
  );
});

test('bad JSON is retried once, then refused', async () => {
  const spy = llmReplies('not json', 'still not json');
  const res = await checkGoal(db, 'u1', question);
  expect(res.ok).toBe(false);
  expect(spy).toHaveBeenCalledTimes(2);
});

test('a steer over 200 characters is refused without asking the model', async () => {
  const spy = llmReplies('{"ok":true,"instruction":"x"}');
  expect(await checkSteer(db, 'u1', 'a'.repeat(201), 'task')).toEqual({ ok: false, reason: 'Keep it under 200 characters.' });
  expect(spy).not.toHaveBeenCalled();
});

test('an allowed steer returns the cleaned instruction', async () => {
  llmReplies('{"ok":true,"instruction":"Also ask if they have a window seat."}');
  expect(await checkSteer(db, 'u1', 'window seat?', 'Book a table for 2.')).toEqual({
    ok: true,
    instruction: 'Also ask if they have a window seat.',
  });
});
