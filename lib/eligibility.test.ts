import { expect, test } from 'bun:test';
import { COUNTRIES } from './countries';
import { checkPlace, toE164, type Place } from './eligibility';

const ramen: Place = {
  id: 'p1',
  name: 'Ramen Ichi',
  phone: '+81 3-1234-5678',
  types: ['ramen_restaurant', 'restaurant', 'food'],
  openNow: true,
  address: 'Shibuya, Tokyo',
};

test('an open Tokyo ramen shop is callable in Japanese', () => {
  expect(checkPlace(ramen)).toEqual({ ok: true, e164: '+81312345678', country: 'JP', language: 'ja-JP' });
});

test('US and Canada numbers are blocked', () => {
  expect(checkPlace({ ...ramen, phone: '+1 212-555-0100' })).toEqual({ ok: false, reason: 'blocked_country' });
  expect(checkPlace({ ...ramen, phone: '+1 416-555-0100' })).toEqual({ ok: false, reason: 'blocked_country' });
});

test('a hospital is blocked', () => {
  expect(checkPlace({ ...ramen, types: ['hospital', 'health'] })).toEqual({ ok: false, reason: 'blocked_type' });
});

test('the denylist wins over the allowlist', () => {
  expect(checkPlace({ ...ramen, types: ['restaurant', 'place_of_worship'] })).toEqual({
    ok: false,
    reason: 'blocked_type',
  });
});

test('a type on neither list is unsupported', () => {
  expect(checkPlace({ ...ramen, types: ['car_repair'] })).toEqual({ ok: false, reason: 'unsupported_type' });
});

test('closed or unknown opening status is not callable', () => {
  expect(checkPlace({ ...ramen, openNow: false })).toEqual({ ok: false, reason: 'closed' });
  expect(checkPlace({ ...ramen, openNow: null })).toEqual({ ok: false, reason: 'closed' });
});

test('a place without a phone number is not callable', () => {
  expect(checkPlace({ ...ramen, phone: null })).toEqual({ ok: false, reason: 'no_phone' });
});

test('a country outside the table is unsupported', () => {
  expect(checkPlace({ ...ramen, phone: '+86 10 1234 5678' })).toEqual({ ok: false, reason: 'unsupported_country' });
});

test('garbage phone numbers do not parse', () => {
  expect(toE164('call us')).toBeNull();
});

test('every country costs at most $0.15 a minute', () => {
  for (const c of Object.values(COUNTRIES)) expect(c.ratePerMin).toBeLessThanOrEqual(0.15);
});

test('OSM: a local number is read with the place country, and only the first of several numbers is used', () => {
  expect(toE164('03-1234-5678', 'JP')).toEqual({ e164: '+81312345678', country: 'JP' });
  expect(checkPlace({ ...ramen, phone: '03-1234-5678; 03-9999-0000', countryCode: 'JP' })).toEqual({
    ok: true, e164: '+81312345678', country: 'JP', language: 'ja-JP',
  });
});

test('typed numbers: landlines are callable, personal mobiles are not', async () => {
  const { checkTypedNumber } = await import('./eligibility');
  const now = new Date('2026-12-01T04:00:00Z'); // 13:00 in Tokyo
  expect(checkTypedNumber('+81 3-3463-3667', now)).toEqual({ ok: true, e164: '+81334633667', country: 'JP', language: 'ja-JP' });
  expect(checkTypedNumber('+81 90-1234-5678', now)).toEqual({ ok: false, reason: 'not_landline' });
  expect(checkTypedNumber('+1 212 555 0100', now)).toEqual({ ok: false, reason: 'blocked_country' });
  expect(checkTypedNumber('+86 10 1234 5678', now)).toEqual({ ok: false, reason: 'unsupported_country' });
  expect(checkTypedNumber('call me maybe', now)).toEqual({ ok: false, reason: 'invalid_number' });
});

test('typed numbers: Mexico cannot tell landlines from mobiles, so its numbers are accepted', async () => {
  const { checkTypedNumber } = await import('./eligibility');
  const now = new Date('2026-12-01T19:00:00Z'); // 13:00 in Mexico City
  expect(checkTypedNumber('+52 55 1234 5678', now)).toMatchObject({ ok: true, country: 'MX' });
});

test('typed numbers: outside local business hours the place counts as closed', async () => {
  const { checkTypedNumber } = await import('./eligibility');
  expect(checkTypedNumber('+81 3-3463-3667', new Date('2026-12-01T14:00:00Z'))).toEqual({ ok: false, reason: 'closed' });
});
