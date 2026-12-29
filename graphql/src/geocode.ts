import { z } from 'zod';

import env from '#/env.ts';
import logger from '#/logger.ts';

const API = 'https://maps.googleapis.com/maps/api/geocode/json';

// New York City's five boroughs, used to bias lookups that omit a city, state and ZIP
const NEW_YORK_BOUNDS = '40.4774,-74.2591|40.9176,-73.7004';

// A result no more precise than these would pin a place in the middle of its town
const COARSE_TYPES: Record<string, true> = {
  administrative_area_level_1: true,
  administrative_area_level_2: true,
  administrative_area_level_3: true,
  colloquial_area: true,
  country: true,
  locality: true,
  neighborhood: true,
  political: true,
  postal_code: true,
  sublocality: true,
  sublocality_level_1: true,
};

const componentSchema = z.object({
  long_name: z.string(),
  short_name: z.string(),
  types: z.array(z.string()),
});

const responseSchema = z.object({
  status: z.string(),
  results: z.array(
    z.object({
      types: z.array(z.string()),
      geometry: z.object({ location: z.object({ lat: z.number(), lng: z.number() }) }),
      address_components: z.array(componentSchema).default([]),
    })
  ),
});

interface Place {
  name: string;
  streetAddress?: string | null;
  // Where to look for a place without a street address
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
}

export const ADDRESS_FIELDS = ['streetAddress', 'city', 'state', 'postalCode'] as const;
type AddressField = (typeof ADDRESS_FIELDS)[number];

// The address Google has for a result. Brooklyn and the other boroughs come back without a
// locality, so they fall back to the borough.
function addressOf(components: z.infer<typeof componentSchema>[]) {
  const find = (type: string, name: 'long_name' | 'short_name' = 'long_name') =>
    components.find((component) => component.types.includes(type))?.[name];
  const route = find('route', 'short_name');
  const address: Partial<Record<AddressField, string>> = {
    streetAddress: route && [find('street_number'), route].filter(Boolean).join(' '),
    city: find('locality') ?? find('postal_town') ?? find('sublocality_level_1'),
    state: find('administrative_area_level_1', 'short_name'),
    postalCode: find('postal_code'),
  };
  return address;
}

// What a lookup adds to a venue or an establishment: its coordinates, and whichever parts of its
// address it left empty. Null without an API key, when Google can't place it more precisely than
// its town, or when the lookup fails.
export async function geocodePlace(place: Place) {
  const apiKey = env.GOOGLE_MAPS_GEOLOCATION_API_KEY;
  const street = place.streetAddress?.trim();
  const neighborhood = place.neighborhood?.trim();
  const city = place.city?.trim();
  if (!apiKey || !(street || city || neighborhood)) {
    return null;
  }

  const region = [place.state?.trim(), place.postalCode?.trim()].filter(Boolean).join(' ');
  const url = new URL(API);
  url.searchParams.set(
    'address',
    [place.name, street, !(street && city) && neighborhood, city, region].filter(Boolean).join(', ')
  );
  if (!(city || region)) {
    url.searchParams.set('bounds', NEW_YORK_BOUNDS);
  }
  url.searchParams.set('key', apiKey);

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const { status, results } = responseSchema.parse(await response.json());
    const [match] = status === 'OK' ? results : [];
    if (!match || match.types.every((type) => COARSE_TYPES[type])) {
      return null;
    }
    const found = addressOf(match.address_components);
    const filled: Partial<Record<AddressField, string>> = {};
    for (const field of ADDRESS_FIELDS) {
      const value = found[field];
      if (value && !place[field]?.trim()) {
        filled[field] = value;
      }
    }
    return {
      ...filled,
      latitude: match.geometry.location.lat,
      longitude: match.geometry.location.lng,
    };
  } catch (error) {
    logger.warn({ err: error, place: place.name }, 'Could not geocode place');
    return null;
  }
}
