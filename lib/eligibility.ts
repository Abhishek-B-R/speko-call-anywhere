import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import { BLOCKED_COUNTRIES, COUNTRIES } from './countries';
import { inBusinessHours } from './open-now';

export type Place = {
  id: string;
  name: string;
  phone: string | null;
  types: string[];
  openNow: boolean | null;
  address: string;
  /** ISO country of the place, used to read local-format numbers (OpenStreetMap lists many). */
  countryCode?: string;
};

export type Eligibility =
  | { ok: true; e164: string; country: string; language: string }
  | {
      ok: false;
      reason: 'no_phone' | 'blocked_country' | 'unsupported_country' | 'blocked_type' | 'unsupported_type' | 'closed';
    };

// Matched as substrings of Google Places types, so `ramen_restaurant` counts as a restaurant.
const ALLOWED_TYPES = [
  'restaurant', 'cafe', 'coffee', 'bar', 'bakery', 'hotel', 'lodging', 'hostel', 'inn',
  'hair', 'beauty', 'salon', 'spa', 'store', 'shop', 'museum', 'tourist_attraction', 'travel_agency',
];
const BLOCKED_TYPES = [
  'hospital', 'doctor', 'pharmacy', 'police', 'fire_station', 'government', 'embassy', 'school',
  'university', 'church', 'mosque', 'temple', 'synagogue', 'place_of_worship',
];

export function toE164(raw: string, defaultCountry?: string): { e164: string; country: string } | null {
  const parsed = parsePhoneNumberFromString(raw, defaultCountry as CountryCode | undefined);
  if (!parsed?.isValid() || !parsed.country) return null;
  return { e164: parsed.number, country: parsed.country };
}

const matches = (types: string[], list: string[]) => types.some((t) => list.some((l) => t.includes(l)));

export function checkPlace(place: Place): Eligibility {
  if (!place.phone) return { ok: false, reason: 'no_phone' };
  // OSM may list several numbers separated by ';'; call the first.
  const phone = toE164(place.phone.split(/[;,]/)[0].trim(), place.countryCode);
  if (!phone) return { ok: false, reason: 'no_phone' };
  if (BLOCKED_COUNTRIES.has(phone.country)) return { ok: false, reason: 'blocked_country' };
  const country = COUNTRIES[phone.country];
  if (!country) return { ok: false, reason: 'unsupported_country' };
  if (matches(place.types, BLOCKED_TYPES)) return { ok: false, reason: 'blocked_type' };
  if (!matches(place.types, ALLOWED_TYPES)) return { ok: false, reason: 'unsupported_type' };
  if (place.openNow !== true) return { ok: false, reason: 'closed' };
  return { ok: true, e164: phone.e164, country: phone.country, language: country.languages[0] };
}

export type TypedNumberCheck =
  | { ok: true; e164: string; country: string; language: string }
  | { ok: false; reason: 'invalid_number' | 'not_landline' | 'blocked_country' | 'unsupported_country' | 'closed' };

/**
 * A number the user typed. Only landlines: shops use them, personal phones are mobiles.
 * Mexico can't tell the two apart (every number is FIXED_LINE_OR_MOBILE), so it is accepted there.
 */
export function checkTypedNumber(raw: string, now = new Date()): TypedNumberCheck {
  const parsed = parsePhoneNumberFromString(raw);
  if (!parsed?.isValid() || !parsed.country) return { ok: false, reason: 'invalid_number' };
  if (BLOCKED_COUNTRIES.has(parsed.country)) return { ok: false, reason: 'blocked_country' };
  const country = COUNTRIES[parsed.country];
  if (!country) return { ok: false, reason: 'unsupported_country' };
  const type = parsed.getType();
  if (type !== 'FIXED_LINE' && !(type === 'FIXED_LINE_OR_MOBILE' && parsed.country === 'MX')) {
    return { ok: false, reason: 'not_landline' };
  }
  if (!inBusinessHours(parsed.country, now)) return { ok: false, reason: 'closed' };
  return { ok: true, e164: parsed.number, country: parsed.country, language: country.languages[0] };
}
