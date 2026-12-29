interface Address {
  streetAddress: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
}

interface Located {
  latitude: number | null;
  longitude: number | null;
}

/** Where a venue or an establishment is, or null when that isn't known */
export function pointCoordinates({ latitude, longitude }: Located) {
  return latitude === null && longitude === null ? null : { latitude, longitude };
}

/** "Street" over "City, ST 12345", leaving out whatever isn't set, or null for no address */
export function formatAddress({ streetAddress, city, state, postalCode }: Address) {
  const region = [state, postalCode].filter(Boolean).join(' ');
  const locality = [city, region].filter(Boolean).join(', ');
  return [streetAddress?.trim(), locality].filter(Boolean).join('\n') || null;
}
