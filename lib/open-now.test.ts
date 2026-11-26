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
