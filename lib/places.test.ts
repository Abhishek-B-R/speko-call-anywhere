import { afterEach, expect, mock, test } from 'bun:test';
import { getPlace, searchPlaces } from './places';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function mockFetch(body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return calls;
}

const apiPlace = {
  id: 'ChIJ1',
  displayName: { text: 'Ramen Ichi' },
  internationalPhoneNumber: '+81 3-1234-5678',
  types: ['ramen_restaurant', 'restaurant'],
  currentOpeningHours: { openNow: true },
  formattedAddress: 'Shibuya, Tokyo',
};

test('search maps Places results and attaches eligibility', async () => {
  process.env.GOOGLE_PLACES_API_KEY = 'k';
  const calls = mockFetch({ places: [apiPlace] });
  const [place] = await searchPlaces('ramen shibuya');
  expect(place).toMatchObject({ id: 'ChIJ1', name: 'Ramen Ichi', phone: '+81 3-1234-5678', openNow: true });
  expect(place.eligibility).toEqual({ ok: true, e164: '+81312345678', country: 'JP', language: 'ja-JP' });
  expect(calls[0].url).toBe('https://places.googleapis.com/v1/places:searchText');
  const headers = calls[0].init.headers as Record<string, string>;
  expect(headers['X-Goog-FieldMask']).toBe(
    'places.id,places.displayName,places.internationalPhoneNumber,places.types,places.currentOpeningHours.openNow,places.formattedAddress',
  );
  expect(JSON.parse(String(calls[0].init.body))).toEqual({ textQuery: 'ramen shibuya', maxResultCount: 8 });
});

test('missing opening hours means unknown, and no results means an empty list', async () => {
  mockFetch({ places: [{ ...apiPlace, currentOpeningHours: undefined }] });
  const [place] = await searchPlaces('x');
  expect(place.openNow).toBeNull();
  mockFetch({});
  expect(await searchPlaces('nothing')).toEqual([]);
});

test('getPlace fetches one place by id with the same fields', async () => {
  const calls = mockFetch(apiPlace);
  const place = await getPlace('ChIJ1');
  expect(place?.name).toBe('Ramen Ichi');
  expect(calls[0].url).toBe('https://places.googleapis.com/v1/places/ChIJ1');
  expect((calls[0].init.headers as Record<string, string>)['X-Goog-FieldMask']).toBe(
    'id,displayName,internationalPhoneNumber,types,currentOpeningHours.openNow,formattedAddress',
  );
});

test('getPlace returns null for an unknown id', async () => {
  globalThis.fetch = mock(async () => new Response('{}', { status: 404 })) as unknown as typeof fetch;
  expect(await getPlace('nope')).toBeNull();
});

const osmHit = (id: number, phone: string | undefined, extra: Record<string, string> = {}) => ({
  osm_type: 'node', osm_id: id, name: `Ramen ${id}`, display_name: `Ramen ${id}, Shibuya, Tokyo, Japan`,
  category: 'amenity', type: 'restaurant', address: { country_code: 'jp' },
  extratags: { ...(phone && { phone }), ...extra },
});

test('OSM: without a Google key, search uses Nominatim and puts callable places first', async () => {
  delete process.env.GOOGLE_PLACES_API_KEY;
  const calls = mockFetch([osmHit(1, undefined), osmHit(2, '03-1234-5678', { opening_hours: '24/7' })]);
  const results = await searchPlaces('ramen shibuya');
  const url = new URL(calls[0].url);
  expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search');
  expect(url.searchParams.get('q')).toBe('ramen shibuya');
  expect(url.searchParams.get('limit')).toBe('40');
  expect(url.searchParams.get('extratags')).toBe('1');
  expect((calls[0].init.headers as Record<string, string>)['User-Agent']).toContain('call-anywhere');
  expect(results.map((r) => r.id)).toEqual(['osm:N2', 'osm:N1']);
  expect(results[0]).toMatchObject({ name: 'Ramen 2', phone: '03-1234-5678', countryCode: 'JP', openNow: true, types: ['restaurant', 'amenity'] });
  expect(results[0].eligibility).toEqual({ ok: true, e164: '+81312345678', country: 'JP', language: 'ja-JP' });
  expect(results[1].eligibility).toEqual({ ok: false, reason: 'no_phone' });
});

test('OSM: at most 8 results are shown', async () => {
  delete process.env.GOOGLE_PLACES_API_KEY;
  mockFetch(Array.from({ length: 20 }, (_, i) => osmHit(i + 1, '03-1234-5678')));
  expect(await searchPlaces('ramen')).toHaveLength(8);
});

test('OSM: getPlace looks the place up by its OSM id', async () => {
  delete process.env.GOOGLE_PLACES_API_KEY;
  const calls = mockFetch([osmHit(7, '03-1234-5678')]);
  const place = await getPlace('osm:N7');
  expect(place?.name).toBe('Ramen 7');
  const url = new URL(calls[0].url);
  expect(url.pathname).toBe('/lookup');
  expect(url.searchParams.get('osm_ids')).toBe('N7');
});

test('OSM: an id that is not ours is rejected without a network call', async () => {
  delete process.env.GOOGLE_PLACES_API_KEY;
  const calls = mockFetch([]);
  expect(await getPlace('osm:X1; drop')).toBeNull();
  expect(calls).toHaveLength(0);
});

test('FIX: place lookups give up after a timeout instead of hanging', async () => {
  delete process.env.GOOGLE_PLACES_API_KEY;
  const calls = mockFetch([]);
  await searchPlaces('ramen');
  await getPlace('osm:N1');
  for (const c of calls) expect(c.init.signal).toBeInstanceOf(AbortSignal);
});

test('FIX: a lookup that times out is treated as an unknown place, not a crash', async () => {
  delete process.env.GOOGLE_PLACES_API_KEY;
  globalThis.fetch = mock(async () => { throw new DOMException('timed out', 'TimeoutError'); }) as unknown as typeof fetch;
  expect(await getPlace('osm:N1')).toBeNull();
});
