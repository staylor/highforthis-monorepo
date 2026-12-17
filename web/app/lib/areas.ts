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
  /**
   * Where most of its shows are: west, south, east and north. There when any of its venues is on
   * the map.
   */
  bounds?: [number, number, number, number];
}

/** How near another of an area's venues one has to be, in kilometers: a drive to a show */
const NEAR = 80;
/** How much of an area is in view at first, in kilometers each way: a city, not all around it */
const IN_VIEW = 25;
const KM_PER_DEGREE = 111;

export function pointOf({ coordinates }: Pick<Located, 'coordinates'>) {
  const { latitude, longitude } = coordinates ?? {};
  return typeof latitude === 'number' && typeof longitude === 'number'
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
