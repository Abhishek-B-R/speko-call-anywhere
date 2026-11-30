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
