import { expect, test } from 'bun:test';
import { openNowCountries } from './open-now';

test('at 04:00 UTC it is afternoon in Tokyo and night in Mexico City', () => {
  const open = openNowCountries(new Date('2026-12-01T04:00:00Z'));
  expect(open).toContain('Japan');
  expect(open).not.toContain('Mexico');
});

test('at 18:00 UTC Mexico and Germany are open, Japan is not', () => {
  const open = openNowCountries(new Date('2026-12-01T18:00:00Z'));
  expect(open).toEqual(expect.arrayContaining(['Mexico', 'Germany']));
  expect(open).not.toContain('Japan');
});

test('OSM opening_hours are read in the place local time', async () => {
  const { openFromHours } = await import('./open-now');
  // 04:00 UTC = 13:00 in Tokyo; 14:00 UTC = 23:00
  expect(openFromHours('Mo-Su 11:00-22:00', 'JP', new Date('2026-12-01T04:00:00Z'))).toBe(true);
  expect(openFromHours('Mo-Su 11:00-22:00', 'JP', new Date('2026-12-01T14:00:00Z'))).toBe(false);
  expect(openFromHours('whenever we feel like it', 'JP', new Date('2026-12-01T04:00:00Z'))).toBeNull();
});

test('without opening hours a place counts as open in local business hours (10:00-20:59)', async () => {
  const { inBusinessHours } = await import('./open-now');
  expect(inBusinessHours('JP', new Date('2026-12-01T04:00:00Z'))).toBe(true);
  expect(inBusinessHours('JP', new Date('2026-12-01T14:00:00Z'))).toBe(false);
});
