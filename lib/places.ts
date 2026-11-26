import { checkPlace, type Eligibility, type Place } from './eligibility';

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

const headers = (fieldMask: string) => ({
  'Content-Type': 'application/json',
  'X-Goog-Api-Key': process.env.GOOGLE_PLACES_API_KEY ?? '',
  'X-Goog-FieldMask': fieldMask,
});

export async function searchPlaces(query: string): Promise<(Place & { eligibility: Eligibility })[]> {
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: headers(FIELDS.map((f) => `places.${f}`).join(',')),
    body: JSON.stringify({ textQuery: query, maxResultCount: 8 }),
  });
  if (!res.ok) throw new Error(`Places search failed (${res.status})`);
  const { places = [] } = (await res.json()) as { places?: ApiPlace[] };
  return places.map(toPlace).map((p) => ({ ...p, eligibility: checkPlace(p) }));
}

/** Always re-fetched at dial time: the client's copy of a place is never trusted. */
export async function getPlace(id: string): Promise<Place | null> {
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, {
    headers: headers(FIELDS.join(',')),
  });
  if (!res.ok) return null;
  return toPlace((await res.json()) as ApiPlace);
}
