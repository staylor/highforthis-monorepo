import type {
  AudioObject,
  BlogPosting,
  BreadcrumbList,
  GeoCoordinates,
  MusicEvent,
  MusicGroup,
  MusicVenue,
  Offer,
  Organization,
  PodcastEpisode,
  PodcastSeries,
  PostalAddress,
  VideoObject,
  WebSite,
} from 'schema-dts';

import type { Pages } from '#/routes.ts';
import { socialUrls } from '#/ui/social-icons.tsx';

// What a page is about in schema.org's terms, which a page carries as JSON-LD. Search engines
// read it to show more of a page than its title and description: when and where a show is, a
// video's picture, the way to a page from its section.

/** One thing: what it is, and what's known of it. */
export interface Thing {
  '@type': string;
  [property: string]: unknown;
}

/**
 * Compile-time property check against a schema-dts type, allowing omitted/falsy values that
 * `thing()` strips and nested `Thing` values built by `thing()`.
 */
type SchemaProperties<TSchema> = TSchema extends { '@type': string }
  ? {
      [K in Exclude<keyof TSchema, '@type'>]?:
        | TSchema[K]
        | Thing
        | Thing[]
        | null
        | undefined
        | false
        | '';
    }
  : never;

/** A thing of a type, without the properties nothing is known for: no value, or an empty one. */
function thing<TSchema extends { '@type': string }>(
  type: TSchema['@type'],
  properties: SchemaProperties<TSchema>
): Thing {
  const known = Object.entries(properties as Record<string, unknown>).filter(
    ([, value]) =>
      value !== null &&
      value !== undefined &&
      value !== false &&
      value !== '' &&
      !(Array.isArray(value) && value.length === 0)
  );
  return { '@type': type, ...Object.fromEntries(known) };
}

/** The site's icon, which is also its logo. */
const SITE_ICON = '/favicon.png';

const organizationId = (site: string) => `${site}/#organization`;

/**
 * The site as who publishes it, with its accounts elsewhere. A page that says who published it
 * has this beside it, and refers to it.
 */
export const organization = (site: string, name: string) =>
  thing<Extract<Organization, { '@type': 'Organization' }>>('Organization', {
    '@id': organizationId(site),
    name,
    url: `${site}/`,
    logo: `${site}${SITE_ICON}`,
    sameAs: socialUrls,
  });

/** The site itself, for its home page: its name is what a search result calls the site. */
export const website = (
  site: string,
  { name, description, language }: { name: string; description?: string; language?: string | null }
) =>
  thing<Extract<WebSite, { '@type': 'WebSite' }>>('WebSite', {
    '@id': `${site}/#website`,
    name,
    url: `${site}/`,
    description,
    inLanguage: language,
    publisher: { '@id': organizationId(site) },
  });

/**
 * The way to a page from its section, which a search result shows in place of the page's address:
 * Videos, then the video. The last is the page itself.
 */
export const breadcrumbs = (site: string, crumbs: { name: string; path: string }[]) =>
  thing<Extract<BreadcrumbList, { '@type': 'BreadcrumbList' }>>('BreadcrumbList', {
    itemListElement: crumbs.map(({ name, path }, index) => ({
      '@type': 'ListItem' as const,
      position: index + 1,
      name,
      item: `${site}${path}`,
    })),
  });

interface Venue {
  name: string;
  slug: string;
  streetAddress?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  coordinates?: { latitude?: number | null; longitude?: number | null } | null;
  capacity?: string | null;
  website?: string | null;
}

/** How many it holds, where that's a number like 1,800 or 575, and not "575 standing". */
export function venueCapacity(value?: string | null) {
  const capacity = value?.trim();
  if (!capacity || !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(capacity)) return undefined;
  return Number(capacity.replaceAll(',', ''));
}

/**
 * A venue, as a show's place or on its own page. Its `url` is its page here, and its own site is
 * another page about the same place. The country isn't known, so it isn't said.
 */
export function musicVenue(site: string, pages: Pages, venue: Venue, image?: string) {
  const { streetAddress, city, state, postalCode, coordinates } = venue;
  const hasAddress = Boolean(streetAddress || city || state || postalCode);
  const hasPlace =
    typeof coordinates?.latitude === 'number' && typeof coordinates.longitude === 'number';
  return thing<Extract<MusicVenue, { '@type': 'MusicVenue' }>>('MusicVenue', {
    name: venue.name,
    url: `${site}${pages.venue.href({ slug: venue.slug })}`,
    address:
      hasAddress &&
      thing<Extract<PostalAddress, { '@type': 'PostalAddress' }>>('PostalAddress', {
        streetAddress,
        addressLocality: city,
        addressRegion: state,
        postalCode,
      }),
    geo:
      hasPlace &&
      thing<Extract<GeoCoordinates, { '@type': 'GeoCoordinates' }>>('GeoCoordinates', {
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
      }),
    image,
    maximumAttendeeCapacity: venueCapacity(venue.capacity),
    sameAs: venue.website,
  });
}

interface Artist {
  name: string;
  slug: string;
  website?: string | null;
  appleMusic?: { url?: string | null } | null;
}

/** An artist, as who's playing a show or on their own page. A group can be one musician. */
export const musicGroup = (site: string, pages: Pages, artist: Artist, image?: string) =>
  thing<Extract<MusicGroup, { '@type': 'MusicGroup' }>>('MusicGroup', {
    name: artist.name,
    url: `${site}${pages.artist.href({ slug: artist.slug })}`,
    image,
    sameAs: [artist.appleMusic?.url, artist.website].filter((url): url is string => Boolean(url)),
  });

interface Schedule {
  localDate: string;
  localTime?: string | null;
  startsAt?: number | null;
}

/**
 * When a show starts, as ISO 8601: its date, with the time on the venue's clock once that's
 * announced, and how far that clock is from UTC when the show's exact start is known. Most shows
 * come from listings that give the venue's clock and no time zone, and a time without an offset
 * says just that: the time where the show is.
 */
export function startDate({ localDate, localTime, startsAt }: Schedule) {
  if (!localTime) {
    return localDate;
  }
  const clock = `${localDate}T${localTime}`;
  const minutes =
    typeof startsAt === 'number' ? Math.round((Date.parse(`${clock}Z`) - startsAt) / 60_000) : NaN;
  // No zone is further from UTC than fourteen hours, so anything past that is a mistake in the
  // data, which the venue's clock alone doesn't repeat
  if (!Number.isFinite(minutes) || Math.abs(minutes) > 14 * 60) {
    return clock;
  }
  const part = (value: number) => String(Math.trunc(value)).padStart(2, '0');
  const ahead = Math.abs(minutes);
  return `${clock}${minutes < 0 ? '-' : '+'}${part(ahead / 60)}:${part(ahead % 60)}`;
}

interface Show {
  id: string;
  url?: string | null;
  schedule: Schedule;
  artists: Artist[];
  venue: Venue;
}

/**
 * A show: what it's called, when it starts, where, who's playing and where its tickets are.
 */
export const musicEvent = (
  site: string,
  pages: Pages,
  show: Show,
  { name, description, image }: { name: string; description?: string; image?: string }
) =>
  thing<Extract<MusicEvent, { '@type': 'MusicEvent' }>>('MusicEvent', {
    name,
    description,
    url: `${site}${pages.shows.show.href({ id: show.id })}`,
    startDate: startDate(show.schedule),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: musicVenue(site, pages, show.venue),
    performer: show.artists.map((artist) => musicGroup(site, pages, artist)),
    image,
    offers:
      show.url &&
      thing<Extract<Offer, { '@type': 'Offer' }>>('Offer', {
        url: show.url,
      }),
  });

interface Post {
  slug: string;
  title: string;
  date?: number | null;
  updatedAt?: number | null;
}

/** A post: its headline, when it was published or updated, and the site as who wrote and published it. */
export function blogPosting(
  site: string,
  pages: Pages,
  post: Post,
  { description, image }: { description?: string; image?: string }
) {
  const url = `${site}${pages.post.href({ slug: post.slug })}`;
  const publisher = { '@id': organizationId(site) };
  return thing<Extract<BlogPosting, { '@type': 'BlogPosting' }>>('BlogPosting', {
    headline: post.title,
    description,
    image,
    datePublished: typeof post.date === 'number' ? new Date(post.date).toISOString() : undefined,
    dateModified:
      typeof post.updatedAt === 'number' ? new Date(post.updatedAt).toISOString() : undefined,
    url,
    mainEntityOfPage: url,
    author: publisher,
    publisher,
  });
}

interface Video {
  dataId: string;
  slug: string;
  title: string;
  publishedISO?: string | null;
  thumbnails: readonly { url: string; width: number }[];
}

/** A video: its pictures, widest first, when it was published, and its player on YouTube. */
export const videoObject = (site: string, pages: Pages, video: Video, description?: string) =>
  thing<Extract<VideoObject, { '@type': 'VideoObject' }>>('VideoObject', {
    name: video.title,
    description,
    thumbnailUrl: video.thumbnails.toSorted((a, b) => b.width - a.width).map(({ url }) => url),
    uploadDate: video.publishedISO,
    embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(video.dataId)}`,
    url: `${site}${pages.video.href({ slug: video.slug })}`,
  });

interface Series {
  title?: string | null;
  description?: string | null;
  feedLink?: string | null;
}

/** The podcast: its name, what it's about, and its feed. */
export const podcastSeries = (site: string, pages: Pages, series: Series, image?: string) =>
  thing<Extract<PodcastSeries, { '@type': 'PodcastSeries' }>>('PodcastSeries', {
    name: series.title,
    description: series.description,
    url: `${site}${pages.podcast.index.href()}`,
    image,
    webFeed: series.feedLink,
  });

interface Episode {
  id: string;
  title: string;
  date?: number | null;
  audio?: { duration?: number | null } | null;
}

/** An episode of the podcast, with its audio and how long that runs. */
export function podcastEpisode(
  site: string,
  pages: Pages,
  episode: Episode,
  {
    description,
    audioUrl,
    series,
  }: { description?: string; audioUrl?: string; series?: Series | null }
) {
  const duration = episode.audio?.duration;
  return thing<Extract<PodcastEpisode, { '@type': 'PodcastEpisode' }>>('PodcastEpisode', {
    name: episode.title,
    description,
    url: `${site}${pages.podcast.show.href({ id: episode.id })}`,
    datePublished:
      typeof episode.date === 'number' ? new Date(episode.date).toISOString() : undefined,
    associatedMedia:
      audioUrl &&
      thing<Extract<AudioObject, { '@type': 'AudioObject' }>>('AudioObject', {
        contentUrl: audioUrl,
        // In whole seconds, as ISO 8601 writes a length of time
        duration: typeof duration === 'number' ? `PT${Math.round(duration)}S` : undefined,
      }),
    partOfSeries: series?.title && podcastSeries(site, pages, series),
  });
}
