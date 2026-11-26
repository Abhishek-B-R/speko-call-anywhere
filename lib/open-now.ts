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

/** Countries where it's 10:00–20:59 local time, when most shops and restaurants are open. */
export function openNowCountries(now = new Date()): string[] {
  return Object.entries(ZONES)
    .filter(([, timeZone]) => {
      const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now));
      return hour >= 10 && hour < 21;
    })
    .map(([code]) => COUNTRIES[code].name);
}
