import jwt from 'jsonwebtoken';
import { z } from 'zod';

import env from '#/env.ts';

const CATALOG = 'https://api.music.apple.com/v1/catalog/us';

const artworkSchema = z.object({
  width: z.number(),
  height: z.number(),
  url: z.string(),
  bgColor: z.string().optional(),
  textColor1: z.string().optional(),
  textColor2: z.string().optional(),
});

const albumSchema = z.object({
  id: z.string(),
  attributes: z.object({
    name: z.string(),
    artistName: z.string(),
    releaseDate: z.string().optional(),
    url: z.string().optional(),
    artwork: artworkSchema.optional(),
  }),
});

const searchSchema = z.object({
  results: z.object({ albums: z.object({ data: z.array(albumSchema) }).optional() }),
});

const albumsSchema = z.object({ data: z.array(albumSchema) });

const artistSchema = z.object({
  id: z.string(),
  attributes: z.object({
    name: z.string(),
    url: z.string().optional(),
    artwork: artworkSchema.optional(),
  }),
});

const artistSearchSchema = z.object({
  results: z.object({ artists: z.object({ data: z.array(artistSchema) }).optional() }),
});

type Artwork = z.infer<typeof artworkSchema>;

export interface Album {
  id: string;
  name: string;
  artistName: string;
  releaseDate: string | null;
  url: string | null;
  artwork: Artwork;
}

/** An artist in Apple Music's catalog */
interface CatalogArtist {
  id: string;
  name: string;
  url: string | null;
  artwork: Artwork | null;
}

/** Whether the MusicKit key the Apple Music API needs is set */
export function hasAppleMusicKeys() {
  return Boolean(env.APPLE_MUSIC_KEY_ID && env.APPLE_MUSIC_TEAM_ID && env.APPLE_MUSIC_PRIVATE_KEY);
}

const TOKEN_TTL_MS = 55 * 60 * 1000;
let cachedToken: { key: string; token: string; expiresAt: number } | undefined;

// A developer token for the Apple Music API, signed with a MusicKit private key
export function developerToken() {
  const {
    APPLE_MUSIC_KEY_ID: keyid,
    APPLE_MUSIC_TEAM_ID: issuer,
    APPLE_MUSIC_PRIVATE_KEY: privateKey,
  } = env;
  if (!keyid || !issuer || !privateKey) {
    throw new Error(
      'Set APPLE_MUSIC_KEY_ID, APPLE_MUSIC_TEAM_ID and APPLE_MUSIC_PRIVATE_KEY to search Apple Music.'
    );
  }
  const key = `${keyid}:${issuer}:${privateKey}`;
  const now = Date.now();
  if (cachedToken && cachedToken.key === key && cachedToken.expiresAt > now) {
    return cachedToken.token;
  }
  const token = jwt.sign({}, privateKey, {
    algorithm: 'ES256',
    expiresIn: '1h',
    issuer,
    keyid,
  });
  cachedToken = { key, token, expiresAt: now + TOKEN_TTL_MS };
  return token;
}

async function catalog(path: string, params: Record<string, string>, timeoutMs = 10_000) {
  const url = new URL(`${CATALOG}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${developerToken()}` },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`Apple Music returned HTTP ${response.status}.`);
  }
  return response.json();
}

// An album without artwork has no cover to add
function toAlbums(data: z.infer<typeof albumSchema>[]): Album[] {
  return data.flatMap(({ id, attributes: { artwork, releaseDate, url, ...rest } }) =>
    artwork ? [{ ...rest, id, releaseDate: releaseDate ?? null, url: url ?? null, artwork }] : []
  );
}

export async function searchAlbums(term: string) {
  const { results } = searchSchema.parse(
    await catalog('/search', { term, types: 'albums', limit: '25' })
  );
  return toAlbums(results.albums?.data ?? []);
}

/** The artists Apple Music finds for a name, the likeliest first */
export async function searchArtists(term: string): Promise<CatalogArtist[]> {
  const { results } = artistSearchSchema.parse(
    await catalog('/search', { term, types: 'artists', limit: '10' })
  );
  return (results.artists?.data ?? []).map(({ id, attributes }) => ({
    id,
    name: attributes.name,
    url: attributes.url ?? null,
    artwork: attributes.artwork ?? null,
  }));
}

/** The albums Apple Music has for these catalog IDs. One it doesn't have is left out. */
export async function getAlbums(ids: string[], timeoutMs?: number) {
  const { data } = albumsSchema.parse(await catalog('/albums', { ids: ids.join(',') }, timeoutMs));
  return toAlbums(data);
}

// Artwork URLs are templates that take the size to download in place of {w} and {h}
export function artworkUrl({ url }: Artwork, width: number, height: number) {
  return url.replace('{w}', String(width)).replace('{h}', String(height));
}
