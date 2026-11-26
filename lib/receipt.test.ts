import { expect, test } from 'bun:test';
import type { calls } from './db/schema';
import { toReceiptView } from './receipt';

const call = {
  id: 'c1', spekoCallId: 's', userId: 'owner', placeId: 'p', placeName: 'Ramen Ichi', placePhone: '+81312345678',
  country: 'JP', language: 'ja-JP', kind: 'booking', parentCallId: null, task: 't', callerPhone: '+919876543210',
  status: 'ended', outcome: 'booked', summaryEn: 'Booked for 2.', details: { partySize: 2 },
  turns: [{ id: 't1', speaker: 'agent', text: 'もしもし', en: 'Hello', final: true, at: '2026-12-01T10:00:00Z' }],
  steerCount: 0, wrapUpSent: false, reservedUsd: '0.7', costUsd: '0.31', routes: { stt: 'deepgram nova-3' },
  shareTranscript: false, idempotencyKey: 'k', createdAt: new Date('2026-12-01T10:00:00Z'), endedAt: new Date('2026-12-01T10:01:42Z'),
} satisfies typeof calls.$inferSelect;

test('the owner sees the transcript and the cancel button', () => {
  const v = toReceiptView(call, 'owner');
  expect(v.turns).toHaveLength(1);
  expect(v.canCancel).toBe(true);
  expect(v.durationSeconds).toBe(102);
  expect(v.language).toBe('Japanese');
});

test('others see no transcript unless it was shared, and never the cancel button', () => {
  expect(toReceiptView(call, 'stranger').turns).toBeNull();
  expect(toReceiptView(call, null).canCancel).toBe(false);
  expect(toReceiptView({ ...call, shareTranscript: true }, null).turns).toHaveLength(1);
});

test("the caller's phone number never reaches the view", () => {
  expect(JSON.stringify(toReceiptView(call, 'owner'))).not.toContain('9876543210');
});

test('only booked, non-cancel calls can be cancelled', () => {
  expect(toReceiptView({ ...call, outcome: 'answered' }, 'owner').canCancel).toBe(false);
  expect(toReceiptView({ ...call, kind: 'cancel' }, 'owner').canCancel).toBe(false);
});

test("MINOR: the booker's name is shown only to the owner", () => {
  const withName = { ...call, details: { name: 'Abhishek', partySize: 2 } };
  expect(toReceiptView(withName, 'owner').details.name).toBe('Abhishek');
  expect(toReceiptView(withName, null).details).toEqual({ partySize: 2 });
});
