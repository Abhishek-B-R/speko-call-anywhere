import { checkPlace, type Eligibility, type Place } from './eligibility';
import { inBusinessHours, openFromHours } from './open-now';

const FIELDS = ['id', 'displayName', 'internationalPhoneNumber', 'types', 'currentOpeningHours.openNow', 'formattedAddress'];

type ApiPlace = {
  id: string;
  displayName?: { text: string };
  internationalPhoneNumber?: string;
  types?: string[];
  currentOpeningHours?: { openNow?: boolean };
  formattedAddress?: string;
};

const toPlace = (p: ApiPlace): Place => ({
  id: p.id,
  name: p.displayName?.text ?? 'Unknown place',
  phone: p.internationalPhoneNumber ?? null,
  types: p.types ?? [],
  openNow: p.currentOpeningHours?.openNow ?? null,
  address: p.formattedAddress ?? '',
});

// Never let a slow places service hang the search box or a call.
const TIMEOUT_MS = 8000;

const headers = (fieldMask: string) => ({
  'Content-Type': 'application/json',
  'X-Goog-Api-Key': process.env.GOOGLE_PLACES_API_KEY ?? '',
  'X-Goog-FieldMask': fieldMask,
});

type Result = Place & { eligibility: Eligibility };

/** Google Places when a key is set, else OpenStreetMap (free, thinner phone coverage outside Japan). */
export async function searchPlaces(query: string): Promise<Result[]> {
  return process.env.GOOGLE_PLACES_API_KEY ? searchGoogle(query) : searchOsm(query);
}

export async function getPlace(id: string): Promise<Place | null> {
  // A timeout or network error means we can't vouch for the place: treat it as unknown.
  return (id.startsWith('osm:') ? getOsm(id) : getGoogle(id)).catch(() => null);
}

async function searchGoogle(query: string): Promise<Result[]> {
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: headers(FIELDS.map((f) => `places.${f}`).join(',')),
    body: JSON.stringify({ textQuery: query, maxResultCount: 8 }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Places search failed (${res.status})`);
  const { places = [] } = (await res.json()) as { places?: ApiPlace[] };
  return places.map(toPlace).map((p) => ({ ...p, eligibility: checkPlace(p) }));
}

/** Always re-fetched at dial time: the client's copy of a place is never trusted. */
async function getGoogle(id: string): Promise<Place | null> {
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, {
    headers: headers(FIELDS.join(',')),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return null;
  return toPlace((await res.json()) as ApiPlace);
}

// OpenStreetMap via the public Nominatim server. Its policy: max 1 request/s, a real User-Agent,
// no type-ahead search (so the form searches on Enter).
// shortcut: no shared cache or rate limiter; move to a paid geocoder or our own Nominatim if traffic grows.
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const OSM_HEADERS = { 'User-Agent': 'call-anywhere/1.0 (+https://call-anywhere.vercel.app)' };
const OSM_ID = /^osm:([NWR])(\d{1,12})$/;

type OsmHit = {
  osm_type: 'node' | 'way' | 'relation';
  osm_id: number;
  name?: string;
  display_name: string;
  category: string;
  type: string;
  address?: { country_code?: string };
  extratags?: Record<string, string>;
};

function osmToPlace(h: OsmHit): Place {
  const tags = h.extratags ?? {};
  const countryCode = h.address?.country_code?.toUpperCase();
  const hours = tags.opening_hours;
  const fromTag = hours && countryCode ? openFromHours(hours, countryCode) : null;
  return {
    id: `osm:${h.osm_type[0].toUpperCase()}${h.osm_id}`,
    name: h.name || h.display_name.split(',')[0],
    phone: tags.phone ?? tags['contact:phone'] ?? null,
    types: [h.type, h.category],
    openNow: countryCode ? (fromTag ?? inBusinessHours(countryCode)) : null,
    address: h.display_name.split(',').slice(1, 4).join(',').trim(),
    countryCode,
  };
}

async function searchOsm(query: string): Promise<Result[]> {
  const url = new URL(`${NOMINATIM}/search`);
  url.search = new URLSearchParams({ q: query, format: 'jsonv2', extratags: '1', addressdetails: '1', limit: '40' }).toString();
  const res = await fetch(url, { headers: OSM_HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`OpenStreetMap search failed (${res.status})`);
  const places = ((await res.json()) as OsmHit[]).map(osmToPlace).map((p) => ({ ...p, eligibility: checkPlace(p) }));
  // Callable places first, so people see what they can actually call.
  return [...places.filter((p) => p.eligibility.ok), ...places.filter((p) => !p.eligibility.ok)].slice(0, 8);
}

async function getOsm(id: string): Promise<Place | null> {
  const m = OSM_ID.exec(id);
  if (!m) return null;
  const url = new URL(`${NOMINATIM}/lookup`);
  url.search = new URLSearchParams({ osm_ids: `${m[1]}${m[2]}`, format: 'jsonv2', extratags: '1', addressdetails: '1' }).toString();
  const res = await fetch(url, { headers: OSM_HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) return null;
  const [hit] = (await res.json()) as OsmHit[];
  return hit ? osmToPlace(hit) : null;
}
