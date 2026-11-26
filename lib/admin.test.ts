import { expect, test } from 'bun:test';
import { isAdmin } from './admin';

test('admin emails match case-insensitively and ignore spaces', () => {
  process.env.ADMIN_EMAILS = ' Me@Example.com , ops@example.com';
  expect(isAdmin('me@example.com')).toBe(true);
  expect(isAdmin('OPS@example.com')).toBe(true);
  expect(isAdmin('someone@example.com')).toBe(false);
});

test('no admins when the env var is empty', () => {
  process.env.ADMIN_EMAILS = '';
  expect(isAdmin('')).toBe(false);
  expect(isAdmin('me@example.com')).toBe(false);
});
