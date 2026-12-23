interface Place {
  name: string;
  address?: string | null;
  latitude: number;
  longitude: number;
}

/** Whether the reader is on an Android device, which has no Apple Maps app for a link to open. */
export const isAndroid = (request: Request) =>
  /\bAndroid\b/i.test(request.headers.get('user-agent') ?? '');

/**
 * Where "Open in Maps" goes: Google Maps on Android, and Apple Maps anywhere else. Google's search
 * takes no point beside the words, so a venue without an address is only its point there.
 */
export function mapsLink({ name, address, latitude, longitude }: Place, android = false) {
  const point = `${latitude},${longitude}`;
  if (android) {
    const lines = address?.split('\n').map((line) => line.trim());
    const where = lines?.filter(Boolean).join(', ');
    const query = where ? `${name}, ${where}` : point;
    return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query })}`;
  }
  return `https://maps.apple.com/?${new URLSearchParams({ q: name, ll: point, z: '18' })}`;
}
