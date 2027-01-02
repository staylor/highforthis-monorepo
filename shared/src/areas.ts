import { createHash } from 'node:crypto';

import {
  showsMapFrames,
  type MapView,
  type ShowsMapFrame,
  type ShowsMapPin,
  type SiteMapId,
} from './shows-map.ts';

/** Raise it when the drawing changes, so that the saved pictures are drawn again. */
const SHOWS_MAP_VERSION = 1;

/** West, south, east and north */
export type MapBounds = readonly [west: number, south: number, east: number, north: number];

/** What the shows map's picture is drawn from: where it opens, and the pins */
export interface ShowsMapSnapshot {
  bounds: MapBounds;
  pins: ShowsMapPin[];
  /** Whether a pin has a number only when it's several, as the places' do */
  plain?: boolean;
}

/** What an area needs of a venue: where it is, and how many shows it has */
interface Located {
  city?: string | null;
  coordinates?: { latitude?: number | null; longitude?: number | null } | null;
  shows: readonly unknown[];
}

export interface Area<TVenue> {
  /** The city with the most of the venues, which those around it go by too */
  name: string;
  venues: TVenue[];
  shows: number;
  /** Where most of its shows are. There when any of its venues is on the map. */
  bounds?: MapBounds;
}

/** How near another of an area's venues one has to be, in kilometers: a drive to a show */
const NEAR = 80;
/** How much of an area is in view at first, in kilometers each way: a city, not all around it */
const IN_VIEW = 25;
const KM_PER_DEGREE = 111;

/** The width of the world at zoom 0, in pixels, as MapLibre has it */
export const WORLD = 512;
const MAX_ZOOM = 13;
/**
 * Room around the middles of the pins: at the sides for half of a venue's name, above for half of a
 * pin, and below for a name and the map's credits.
 */
const MARGIN = { side: 44, top: 40, bottom: 72 };

export function pointOf({ coordinates }: Pick<Located, 'coordinates'>) {
  const { latitude, longitude } = coordinates ?? {};
  return typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
    ? { latitude, longitude }
    : undefined;
}

type Point = NonNullable<ReturnType<typeof pointOf>>;

/** How far apart two points are, near enough: the ground is flat at this distance */
function distance(a: Point, b: Point) {
  const middle = (((a.latitude + b.latitude) / 2) * Math.PI) / 180;
  return (
    KM_PER_DEGREE *
    Math.hypot(a.latitude - b.latitude, (a.longitude - b.longitude) * Math.cos(middle))
  );
}

/** Whether two venues are in one area. One that isn't on the map goes with its city's others. */
function areTogether(a: Located, b: Located) {
  const [from, to] = [pointOf(a), pointOf(b)];
  return from && to ? distance(from, to) <= NEAR : Boolean(a.city) && a.city === b.city;
}

const showsAt = (venues: readonly Located[]) =>
  venues.reduce((total, { shows }) => total + shows.length, 0);

/**
 * The bounds of the venues around the one with the most shows near it. A single venue far from the
 * rest would otherwise have the map so far out that all the others are one pin.
 */
function boundsOf(venues: readonly Located[]): Area<never>['bounds'] {
  const located = venues.flatMap((venue) => {
    const point = pointOf(venue);
    return point ? [{ ...venue, point }] : [];
  });
  const [busiest] = located
    .map(({ point }) => located.filter((other) => distance(point, other.point) <= IN_VIEW))
    .toSorted((a, b) => showsAt(b) - showsAt(a));
  if (!busiest) return undefined;
  const latitudes = busiest.map(({ point }) => point.latitude);
  const longitudes = busiest.map(({ point }) => point.longitude);
  return [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
}

/** The city with the most of the venues, which is the same one whoever is on tour */
function cityOf(venues: readonly Located[]) {
  const inCities = venues.filter(({ city }) => city);
  const [largest] = [...Map.groupBy(inCities, ({ city }) => city).values()].toSorted(
    (a, b) => b.length - a.length || showsAt(b) - showsAt(a)
  );
  return largest?.[0].city;
}

/**
 * Venues by the part of the country they're in, as each is near another of its area's: New York's
 * and New Jersey's together, and Las Vegas's apart. The areas and their venues go from the most
 * shows to the fewest.
 */
export function areasOf<TVenue extends Located & { name: string }>(venues: readonly TVenue[]) {
  let groups: TVenue[][] = [];
  for (const venue of venues) {
    // A venue can be what joins two areas that were apart
    const near = groups.filter((group) => group.some((other) => areTogether(venue, other)));
    groups = [...groups.filter((group) => !near.includes(group)), [...near.flat(), venue]];
  }
  return groups
    .map((group): Area<TVenue> => {
      const sorted = group.toSorted(
        (a, b) => b.shows.length - a.shows.length || a.name.localeCompare(b.name)
      );
      return {
        name: cityOf(group) ?? sorted[0].name,
        venues: sorted,
        shows: showsAt(group),
        bounds: boundsOf(group),
      };
    })
    .toSorted((a, b) => b.shows - a.shows || a.name.localeCompare(b.name));
}

/**
 * What the shows map's picture is drawn from, for the venues with shows coming up. There's none
 * without a venue on the map.
 */
export function showsMapSnapshot(
  venues: readonly (Located & { name: string })[]
): ShowsMapSnapshot | undefined {
  const bounds = areasOf(venues).find((area) => area.bounds)?.bounds;
  if (!bounds) return undefined;
  const pins = venues.flatMap((venue) => {
    const point = pointOf(venue);
    return point ? [{ ...point, shows: venue.shows.length, name: venue.name }] : [];
  });
  return { bounds, pins };
}

/** What a map of the places is drawn from, as `showsMapSnapshot` is for the venues */
export function placesMapSnapshot(
  places: readonly (Omit<Located, 'shows'> & { name: string })[]
): ShowsMapSnapshot | undefined {
  const snapshot = showsMapSnapshot(places.map(asVenue));
  return snapshot && { ...snapshot, plain: true };
}

/** Identifies a map's drawing: its version, where it opens, and its pins. */
export function mapDrawing(snapshot: ShowsMapSnapshot): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        SHOWS_MAP_VERSION,
        snapshot.bounds,
        snapshot.pins.map(({ latitude, longitude, shows, name }) => [
          latitude,
          longitude,
          shows,
          name,
        ]),
        Boolean(snapshot.plain),
      ])
    )
    .digest('base64url');
}

/** The folder in the uploads bucket of a map's saved pictures for a drawing. */
export function mapPreviewFolder(map: SiteMapId, drawing: string): string {
  return `maps/${map}/${drawing}`;
}

/** A place as the maps count it: once, where a venue counts for each of its shows */
export const asVenue = <TPlace extends object>(place: TPlace) => ({ ...place, shows: [place] });

// Web Mercator's polar cutoff, past which log((1 + sin) / (1 - sin)) blows up
const MAX_MERCATOR_LATITUDE = 85.05112878;

/** How far down the world a latitude is, from 0 to 1 */
function mercatorY(latitude: number) {
  const clamped = Math.max(-MAX_MERCATOR_LATITUDE, Math.min(MAX_MERCATOR_LATITUDE, latitude));
  const sin = Math.sin((clamped * Math.PI) / 180);
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
}

const latitudeAt = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** Where to look from to have all of `bounds` in a frame, however narrow the page makes it */
export function viewOf([west, south, east, north]: MapBounds, frame: ShowsMapFrame): MapView {
  const { narrowest, height } = showsMapFrames[frame];
  const [top, bottom] = [mercatorY(north), mercatorY(south)];
  // Dividing by the nothing between a single venue's edges leaves it to the furthest zoom in
  const zoom = Math.min(
    MAX_ZOOM,
    Math.log2((narrowest - MARGIN.side * 2) / (((east - west) / 360) * WORLD)),
    Math.log2((height - MARGIN.top - MARGIN.bottom) / ((bottom - top) * WORLD))
  );
  const lower = (MARGIN.bottom - MARGIN.top) / 2 / (WORLD * 2 ** zoom);
  return { center: [(west + east) / 2, latitudeAt((top + bottom) / 2 + lower)], zoom };
}
