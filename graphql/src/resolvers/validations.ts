import { z } from 'zod';

import { isPublicHttpsUrl } from '#/listings/http.ts';
import { MAXIMUM_PASSWORD_BYTES, MINIMUM_PASSWORD_LENGTH } from '#/passwords.ts';
import { epochMillis, isoInstant } from '#/time.ts';

// An HTTP(S) link, where an empty form field clears what was saved
const httpUrl = z
  .union([z.httpUrl(), z.literal('')])
  .nullish()
  .transform((value) => (value === '' ? null : value));

// --- Artist ---

const appleMusicArtworkInput = z.object({
  bgColor: z.string().nullish(),
  height: z.number().int().nullish(),
  textColor1: z.string().nullish(),
  textColor2: z.string().nullish(),
  url: httpUrl,
  width: z.number().int().nullish(),
});

const appleMusicDataInput = z.object({
  artwork: appleMusicArtworkInput.nullish(),
  id: z.string().nullish(),
  url: httpUrl,
});

// A new artist's slug is made from its name
export const createArtistSchema = z.object({
  name: z.string().min(1),
  description: z.string().nullish(),
  excludeFromSearch: z.boolean().optional(),
  featuredMedia: z.array(z.string()).nullish(),
  website: httpUrl,
});

export const updateArtistSchema = z.object({
  appleMusic: appleMusicDataInput.nullish(),
  description: z.string().nullish(),
  excludeFromSearch: z.boolean().optional(),
  featuredMedia: z.array(z.string()).nullish(),
  name: z.string().min(1).optional(),
  slug: z.string().min(1).optional(),
  website: httpUrl,
});

// --- Media ---

export const updateMediaUploadSchema = z.object({
  altText: z.string().nullish(),
  caption: z.string().nullish(),
  description: z.string().nullish(),
  title: z.string().nullish(),
});

// Apple Music catalog IDs of the albums whose covers to add, at most a page of search results
export const addAlbumCoversSchema = z.array(z.string().regex(/^\d+$/)).min(1).max(25);

// --- Podcast ---

// An episode is saved whole, whether it's new or edited
export const podcastSchema = z.object({
  audio: z.string().nullish(),
  description: z.string().optional(),
  image: z.string().nullish(),
  title: z.string().min(1),
});

// --- Post ---

// EditorState is a complex recursive Lexical structure stored as JSON.
// We validate the top-level shape; Lexical manages the internal structure.
const editorStateInput = z
  .object({
    root: z.record(z.string(), z.any()),
  })
  .nullish();

export const createPostSchema = z.object({
  artists: z.array(z.string()).nullish(),
  date: epochMillis.nullish(),
  editorState: editorStateInput,
  featuredMedia: z.array(z.string()).nullish(),
  status: z.enum(['DRAFT', 'PUBLISH']).optional(),
  summary: z.string().nullish(),
  title: z.string().min(1),
});

export const updatePostSchema = z.object({
  artists: z.array(z.string()).nullish(),
  date: epochMillis.nullish(),
  editorState: editorStateInput,
  featuredMedia: z.array(z.string()).nullish(),
  status: z.enum(['DRAFT', 'PUBLISH']).optional(),
  summary: z.string().nullish(),
  title: z.string().min(1).optional(),
});

// --- Establishment ---

// A cuisine or a neighborhood. A new one's slug is made from its name, and a new establishment's
// from its title.
export const createTermSchema = z.object({
  name: z.string().min(1),
});

export const updateTermSchema = z.object({
  name: z.string().min(1).optional(),
  slug: z.string().min(1).optional(),
});

// A pair to save, or null for both to clear what was saved and look the address up again
const coordinatesInput = z
  .object({
    latitude: z.number().min(-90).max(90).nullish(),
    longitude: z.number().min(-180).max(180).nullish(),
  })
  .refine(
    ({ latitude, longitude }) => (typeof latitude === 'number') === (typeof longitude === 'number'),
    'Enter both latitude and longitude.'
  )
  .nullish()
  .transform((coordinates) => {
    if (coordinates === undefined) return undefined;
    const { latitude = null, longitude = null } = coordinates ?? {};
    return latitude !== null && longitude !== null
      ? { latitude, longitude }
      : { latitude: null, longitude: null };
  });

// An optional ID, where an empty value clears what was picked
const optionalId = z
  .string()
  .trim()
  .nullish()
  .transform((value) => (value === '' ? null : value));

const establishmentType = z.enum(['BAR', 'RESTAURANT']);

export const createEstablishmentSchema = z.object({
  city: z.string().nullish(),
  coordinates: coordinatesInput,
  cuisine: optionalId,
  description: z.string().nullish(),
  neighborhood: optionalId,
  postalCode: z.string().nullish(),
  state: z.string().nullish(),
  streetAddress: z.string().nullish(),
  title: z.string().min(1),
  type: establishmentType,
  website: httpUrl,
});

export const updateEstablishmentSchema = createEstablishmentSchema.extend({
  slug: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  type: establishmentType.optional(),
});

// --- Show ---

const SHOW_NEEDS_ARTIST = 'A show needs an artist';

// A show's lineup as it's saved: at least one artist, as shows added from a CSV or a venue's
// listings have
const lineup = z.array(z.string().min(1), SHOW_NEEDS_ARTIST).min(1, SHOW_NEEDS_ARTIST);

const schedule = z.object({
  localDate: z.string(),
  localTime: z.string().nullish(),
  timeZone: z.string().nullish(),
  startsAt: epochMillis.nullish(),
});

export const createShowSchema = z.object({
  artists: lineup,
  attended: z.boolean().optional(),
  schedule,
  notes: z.string().nullish(),
  title: z.string().nullish(),
  url: httpUrl,
  venue: z.string().min(1),
});

export const bulkCreateShowsSchema = z
  .array(
    z.object({
      artists: z.array(z.string().trim().min(1)).min(1),
      attended: z.boolean().nullish(),
      schedule,
      venue: z.string().trim().min(1),
    })
  )
  .min(1);

export const updateShowSchema = z.object({
  // Left out, the lineup stays as it is
  artists: lineup.optional(),
  attended: z.boolean().optional(),
  schedule: schedule.nullish(),
  notes: z.string().nullish(),
  title: z.string().nullish(),
  url: httpUrl,
  venue: z.string().min(1).optional(),
});

export const importListingsSchema = z
  .array(
    z.object({
      artists: z.array(z.string().trim().min(1)).min(1),
      sourceId: z.string().min(1),
    })
  )
  .min(1);

// --- User ---

// The same length `pnpm db:reset-admin-password` asks for, up to bcrypt's 72-byte limit
const password = z
  .string()
  .min(MINIMUM_PASSWORD_LENGTH, `A password needs at least ${MINIMUM_PASSWORD_LENGTH} characters`)
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= MAXIMUM_PASSWORD_BYTES,
    `A password can be at most ${MAXIMUM_PASSWORD_BYTES} bytes`
  );

export const createUserSchema = z.object({
  bio: z.string().nullish(),
  // Signing in trims what's typed, so a saved email has no spaces around it either
  email: z.string().trim().nullish(),
  name: z.string().nullish(),
  password: password.nullish(),
  roles: z.array(z.string()).nullish(),
});

export const updateUserSchema = z.object({
  bio: z.string().nullish(),
  email: z.string().trim().min(1).optional(),
  name: z.string().nullish(),
  // Left out or null, the user keeps the password they have
  password: password.nullish(),
  roles: z.array(z.string()).nullish(),
});

// --- Venue ---

// An empty form field clears the listings page
const listingsUrl = z
  .union([
    z.string().refine(isPublicHttpsUrl, 'Listings URL must be a public https:// URL'),
    z.literal(''),
  ])
  .nullish()
  .transform((value) => (value === '' ? null : value));

// A new venue's slug is made from its name
export const createVenueSchema = z.object({
  capacity: z.string().nullish(),
  city: z.string().nullish(),
  coordinates: coordinatesInput,
  description: z.string().nullish(),
  excludeFromSearch: z.boolean().optional(),
  featuredMedia: z.array(z.string()).nullish(),
  listingsUrl,
  name: z.string().min(1),
  permanentlyClosed: z.boolean().optional(),
  postalCode: z.string().nullish(),
  state: z.string().nullish(),
  streetAddress: z.string().nullish(),
  website: httpUrl,
});

export const updateVenueSchema = z.object({
  capacity: z.string().nullish(),
  city: z.string().nullish(),
  coordinates: coordinatesInput,
  description: z.string().nullish(),
  excludeFromSearch: z.boolean().optional(),
  featuredMedia: z.array(z.string()).nullish(),
  listingsUrl,
  name: z.string().min(1).optional(),
  permanentlyClosed: z.boolean().optional(),
  postalCode: z.string().nullish(),
  slug: z.string().min(1).optional(),
  state: z.string().nullish(),
  streetAddress: z.string().nullish(),
  website: httpUrl,
});

// --- Video ---

export const createVideoSchema = z.object({
  dataId: z.string().min(1),
  dataPlaylistId: z.string().min(1),
  dataType: z.string().min(1).optional(),
  position: z.number().int().optional(),
  publishedAt: epochMillis,
  publishedISO: isoInstant.nullish(),
  slug: z.string(),
  title: z.string().min(1),
  year: z.number().int(),
});

export const updateVideoSchema = z.object({
  dataId: z.string().min(1).optional(),
  dataPlaylistId: z.string().min(1).optional(),
  dataType: z.string().min(1).optional(),
  position: z.number().int().optional(),
  publishedAt: epochMillis.optional(),
  publishedISO: isoInstant.optional(),
  slug: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  year: z.number().int().optional(),
});

// --- Settings ---

export const siteSettingsSchema = z.object({
  copyrightText: z.string().nullish(),
  emailAddress: z.string().nullish(),
  language: z.string().nullish(),
  siteTitle: z.string().nullish(),
  siteUrl: httpUrl,
  tagline: z.string().nullish(),
});

const cropDimension = z.number().int().positive().max(100_000_000).nullish();

const mediaCropSettingInput = z.object({
  height: cropDimension,
  name: z.string(),
  width: cropDimension,
});

export const mediaSettingsSchema = z.object({
  crops: z.array(mediaCropSettingInput).nullish(),
});

export const podcastSettingsSchema = z.object({
  category: z.string().nullish(),
  copyrightText: z.string().nullish(),
  description: z.string().nullish(),
  explicit: z.string().nullish(),
  feedLink: httpUrl,
  generator: z.string().nullish(),
  image: z.string().nullish(),
  itunesEmail: z.string().nullish(),
  itunesName: z.string().nullish(),
  language: z.string().nullish(),
  managingEditor: z.string().nullish(),
  title: z.string().nullish(),
  websiteLink: httpUrl,
});
