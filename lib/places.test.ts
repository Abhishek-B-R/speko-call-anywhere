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
