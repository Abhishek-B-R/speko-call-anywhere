import opening_hours from 'opening_hours';
import { COUNTRIES } from './countries';

// Main business time zone per country. shortcut: one zone per country; Brazil and Indonesia span several.
const ZONES: Record<string, string> = {
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  MX: 'America/Mexico_City',
  DE: 'Europe/Berlin',
  IN: 'Asia/Kolkata',
  BR: 'America/Sao_Paulo',
  TH: 'Asia/Bangkok',
  NL: 'Europe/Amsterdam',
  ID: 'Asia/Jakarta',
};

/** The wall-clock time in a country, as a Date whose local fields hold it (what opening_hours reads). */
function localWallClock(country: string, now: Date): Date | null {
  const timeZone = ZONES[country];
  if (!timeZone) return null;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    }).formatToParts(now).map((x) => [x.type, Number(x.value)]),
  );
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute);
}

/** 10:00-20:59 local: when most shops and restaurants are open. Used when hours are unknown. */
export function inBusinessHours(country: string, now = new Date()): boolean {
  const local = localWallClock(country, now);
  return local !== null && local.getHours() >= 10 && local.getHours() < 21;
}

/** Evaluates an OpenStreetMap opening_hours tag in the place's local time. null when it can't be read. */
export function openFromHours(tag: string, country: string, now = new Date()): boolean | null {
  const local = localWallClock(country, now);
  if (!local) return null;
  try {
    return new opening_hours(tag, null).getState(local);
  } catch {
    return null;
  }
}

/** Countries where it's business hours right now. */
export function openNowCountries(now = new Date()): string[] {
  return Object.keys(ZONES)
    .filter((code) => inBusinessHours(code, now))
    .map((code) => COUNTRIES[code].name);
}
