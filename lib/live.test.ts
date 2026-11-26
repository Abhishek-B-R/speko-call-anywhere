import { beforeEach, expect, mock, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { calls } from './db/schema';
import { createTestDb } from './db/test-db';
import { refreshCall, steerCall, type LiveDeps } from './live';

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
const START = new Date('2026-12-01T10:00:00Z');
const at = (s: number) => new Date(START.getTime() + s * 1000);

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(calls).values({
    id: 'c1', spekoCallId: 'spk_1', userId: 'u1', placeId: 'p1', placeName: 'Ramen Ichi', placePhone: '+81312345678',
    country: 'JP', language: 'ja-JP', kind: 'question', task: 'Ask about vegan ramen.', status: 'dialing',
    reservedUsd: '0.54', idempotencyKey: 'k1',
  });
});

const entry = (id: string, source: 'user' | 'agent', text: string, startS: number, final = true) => ({
  id, index: 0, source, text, started_at: at(startS).toISOString(), ended_at: final ? at(startS + 2).toISOString() : null,
  provider: 'deepgram', model: 'nova-3', metadata: {},
});

function fakeDeps(entries: ReturnType<typeof entry>[][], status = 'active') {
  let poll = 0;
  const translate = mock(async (_s: string, user: string) => {
    const items = JSON.parse(user) as { id: string; text: string }[];
    return Object.fromEntries(items.map((i) => [i.id, `EN:${i.text}`]));
  });
  const sendMessage = mock(async () => ({}));
  const deps: LiveDeps = {
    getCall: async () => ({ status, ended_at: null, transcript: { entries: entries[Math.min(poll++, entries.length - 1)] } }) as never,
    sendMessage,
    askJson: translate as never,
  };
  return { deps, translate, sendMessage };
}

test('turns are upserted across polls and each is translated once', async () => {
  const a = entry('t1', 'agent', 'もしもし', 0);
  const bPartial = entry('t2', 'user', 'はい', 3, false);
  const bFinal = entry('t2', 'user', 'はい、ラーメン屋です', 3);
  const { deps, translate } = fakeDeps([[a, bPartial], [a, bFinal], [a, bFinal]]);
  await refreshCall(db, deps, 'c1', at(4));
  await refreshCall(db, deps, 'c1', at(6));
  const res = await refreshCall(db, deps, 'c1', at(8));
  expect(res.turns).toEqual([
    { id: 't1', speaker: 'agent', text: 'もしもし', en: 'EN:もしもし', final: true, at: at(0).toISOString() },
    { id: 't2', speaker: 'business', text: 'はい、ラーメン屋です', en: 'EN:はい、ラーメン屋です', final: true, at: at(3).toISOString() },
  ]);
  expect(translate).toHaveBeenCalledTimes(2);
  expect(res.status).toBe('live');
});

test('English calls need no translation', async () => {
  await db.update(calls).set({ language: 'en-IN' });
  const { deps, translate } = fakeDeps([[entry('t1', 'user', 'Hello?', 0)]]);
  const res = await refreshCall(db, deps, 'c1', at(2));
  expect(res.turns[0].en).toBe('Hello?');
  expect(translate).not.toHaveBeenCalled();
});

test('the wrap-up instruction goes out once, 15 s before the talk limit', async () => {
  const { deps, sendMessage } = fakeDeps([[entry('t1', 'agent', 'もしもし', 0)]]);
  await refreshCall(db, deps, 'c1', at(104));
  expect(sendMessage).not.toHaveBeenCalled();
  await refreshCall(db, deps, 'c1', at(105));
  await refreshCall(db, deps, 'c1', at(110));
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect((sendMessage.mock.calls[0] as unknown[])[1]).toMatchObject({ mode: 'instruct' });
});

test('an ended Speko call is reported as ended', async () => {
  const { deps } = fakeDeps([[entry('t1', 'agent', 'もしもし', 0)]], 'completed');
  expect((await refreshCall(db, deps, 'c1', at(30))).status).toBe('ended');
});

test('steering is checked, sent, and capped at five', async () => {
  const { deps, sendMessage } = fakeDeps([[]]);
  const check = mock(async () => ({ ok: true as const, instruction: 'Ask for a window seat.' }));
  for (let i = 0; i < 5; i++) expect(await steerCall(db, { ...deps, checkSteer: check }, 'c1', 'u1', 'window?')).toEqual({ ok: true });
  expect(await steerCall(db, { ...deps, checkSteer: check }, 'c1', 'u1', 'window?')).toEqual({ ok: false, reason: 'No steering messages left.' });
  expect(sendMessage).toHaveBeenCalledTimes(5);
  const [row] = await db.select().from(calls).where(eq(calls.id, 'c1'));
  expect(row.steerCount).toBe(5);
});

test('a refused steer is not sent and not counted', async () => {
  const { deps, sendMessage } = fakeDeps([[]]);
  const check = mock(async () => ({ ok: false as const, reason: 'Nope.' }));
  expect(await steerCall(db, { ...deps, checkSteer: check }, 'c1', 'u1', 'insult them')).toEqual({ ok: false, reason: 'Nope.' });
  expect(sendMessage).not.toHaveBeenCalled();
});

test('FIX1: a poll never undoes an ended status written while it was running', async () => {
  const { deps } = fakeDeps([[entry('t1', 'agent', 'もしもし', 0)]], 'completed');
  deps.askJson = (async () => {
    await db.update(calls).set({ status: 'ended', outcome: 'answered' });
    return { t1: 'Hello' };
  }) as never;
  await db.update(calls).set({ status: 'live' });
  await refreshCall(db, deps, 'c1', at(10));
  const [row] = await db.select().from(calls).where(eq(calls.id, 'c1'));
  expect(row.status).toBe('ended');
});
