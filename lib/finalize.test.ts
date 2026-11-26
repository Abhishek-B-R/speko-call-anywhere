import { createHmac } from 'node:crypto';
import { beforeEach, expect, mock, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { blocklist, calls } from './db/schema';
import { createTestDb } from './db/test-db';
import { finalizeCall, verifyWebhook } from './finalize';
import type { LiveDeps } from './live';
import { reserveCall } from './limits';

type TestDb = Awaited<ReturnType<typeof createTestDb>>;
let db: TestDb;
const T0 = '2026-12-01T10:00:00.000Z';
const T1 = '2026-12-01T10:00:03.000Z';

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(calls).values({
    id: 'c1', spekoCallId: 'spk_1', userId: 'u1', placeId: 'p1', placeName: 'Ramen Ichi', placePhone: '+81312345678',
    country: 'JP', language: 'ja-JP', kind: 'booking', task: 'Book for 2 at 7pm.', status: 'dialing',
    reservedUsd: '0.72', idempotencyKey: 'k1', createdAt: new Date(T0),
  });
});

const entries = [
  { id: 't1', index: 0, source: 'agent', text: 'もしもし', started_at: T0, ended_at: T0, provider: 'cartesia', model: 'sonic-3', metadata: {} },
  { id: 't2', index: 1, source: 'user', text: 'はい、大丈夫です', started_at: T1, ended_at: T1, provider: 'deepgram', model: 'nova-3', metadata: {} },
];

function deps(over: { contact?: string; voicemail?: boolean; entries?: typeof entries; analysis?: object } = {}) {
  const askJson = mock(async (system: string) =>
    system.startsWith('Translate')
      ? { t1: 'Hello', t2: 'Yes, that works' }
      : (over.analysis ?? { outcome: 'booked', summaryEn: 'Booked for 2 at 7pm.', details: { partySize: 2, time: '19:00' }, optOut: false }),
  );
  const d: LiveDeps = {
    getCall: async () =>
      ({
        status: 'completed',
        ended_at: T1,
        transcript: { entries: over.entries ?? entries },
        report: {
          contact: over.contact ?? 'connected',
          voicemail: { detected: over.voicemail ?? false },
          cost_micro_usd: '310000',
        },
      }) as never,
    sendMessage: async () => ({}),
    askJson: askJson as never,
  };
  return { d, askJson };
}

const row = async () => (await db.select().from(calls).where(eq(calls.id, 'c1')))[0];

test('a call nobody watched is still finalized from the webhook', async () => {
  const { d } = deps();
  await finalizeCall(db, d, 'c1');
  expect(await row()).toMatchObject({
    status: 'ended',
    outcome: 'booked',
    summaryEn: 'Booked for 2 at 7pm.',
    details: { partySize: 2, time: '19:00' },
    costUsd: '0.3100',
    routes: { stt: 'deepgram nova-3', voice: 'cartesia sonic-3' },
  });
  expect((await row()).turns.map((t) => t.en)).toEqual(['Hello', 'Yes, that works']);
});

test('finalizing twice changes nothing the second time', async () => {
  const { d, askJson } = deps();
  await finalizeCall(db, d, 'c1');
  const calledBefore = askJson.mock.calls.length;
  await finalizeCall(db, d, 'c1');
  expect(askJson.mock.calls.length).toBe(calledBefore);
});

test('voicemail or no answer is no_answer without asking the model, and still counts toward limits', async () => {
  const { d, askJson } = deps({ voicemail: true, entries: [] });
  await finalizeCall(db, d, 'c1');
  expect((await row()).outcome).toBe('no_answer');
  expect(askJson).not.toHaveBeenCalled();
  const again = await reserveCall(db, {
    call: { userId: 'u1', placeId: 'p2', placeName: 'X', placePhone: '+81399999999', country: 'JP', language: 'ja-JP', kind: 'question', task: 't', idempotencyKey: 'k2' },
    isAdmin: false,
    now: new Date(T1),
  });
  expect(again).toEqual({ ok: false, reason: 'user_daily' });
});

test('an opt-out puts the business on the blocklist', async () => {
  const { d } = deps({ analysis: { outcome: 'declined', summaryEn: 'They asked not to get AI calls.', details: {}, optOut: true } });
  await finalizeCall(db, d, 'c1');
  const [blocked] = await db.select().from(blocklist);
  expect(blocked).toMatchObject({ phone: '+81312345678', reason: 'opt_out' });
});

test('an unknown outcome from the model falls back to answered', async () => {
  const { d } = deps({ analysis: { outcome: 'party_time', summaryEn: 's', details: {}, optOut: false } });
  await finalizeCall(db, d, 'c1');
  expect((await row()).outcome).toBe('answered');
});

const SECRET = `whsec_${Buffer.from('test-secret-key').toString('base64')}`;
function sign(id: string, ts: string, body: string) {
  const sig = createHmac('sha256', Buffer.from('test-secret-key')).update(`${id}.${ts}.${body}`).digest('base64');
  return new Headers({ 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': `v1,${sig}` });
}

test('webhook signatures are verified (Standard Webhooks)', () => {
  const now = 1_764_583_200;
  const body = '{"type":"call.report"}';
  expect(verifyWebhook(SECRET, sign('msg_1', String(now), body), body, now)).toBe(true);
  expect(verifyWebhook(SECRET, sign('msg_1', String(now), body), '{"type":"forged"}', now)).toBe(false);
  expect(verifyWebhook(SECRET, sign('msg_1', String(now - 600), body), body, now)).toBe(false);
  expect(verifyWebhook(SECRET, new Headers(), body, now)).toBe(false);
});
