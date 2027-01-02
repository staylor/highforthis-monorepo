import type { APIRequestContext } from '@playwright/test';

// The tests set up data, check what was saved and clean up through the GraphQL server directly,
// signed in as the test admin. It's independent of the admin's UI, so a rewrite of the admin
// can't break the setup or the cleanup.

interface Connection<T> {
  count: number;
  edges: { node: T }[];
}

interface MediaUpload {
  id: string;
  destination: string;
  crops?: { fileName: string; width: number }[];
}

interface Post {
  id: string;
  title: string;
  featuredMedia: MediaUpload[] | null;
}

interface Show {
  id: string;
  title: string | null;
  attended: boolean | null;
  schedule: {
    localDate: string;
    localTime: string | null;
    timeZone: string | null;
    startsAt: number | null;
  };
  venue: { name: string };
}

interface User {
  id: string;
  name: string | null;
  bio: string | null;
}

interface Entity {
  id: string;
  name: string;
}

interface Venue extends Entity {
  capacity: string | null;
  coordinates: { latitude: number | null; longitude: number | null } | null;
  excludeFromSearch: boolean | null;
  permanentlyClosed: boolean | null;
  featuredMedia: { id: string }[] | null;
}

interface Podcast {
  id: string;
  title: string;
  description: string | null;
  image: { id: string } | null;
  audio: { id: string } | null;
}

interface Video {
  id: string;
  title: string;
  slug: string;
  year: number;
}

interface Passkey {
  id: string;
  name: string | null;
}

interface SiteSettings {
  siteTitle: string | null;
  tagline: string | null;
}

interface MediaCrop {
  name: string;
  width: number | null;
  height: number | null;
}

interface Image {
  id: string;
  title: string | null;
  caption: string | null;
}

interface Artist extends Entity {
  description: string | null;
  excludeFromSearch: boolean | null;
  featuredMedia: { id: string }[] | null;
}

interface Establishment {
  id: string;
  type: string;
  title: string;
  slug: string;
  description: string | null;
  city: string | null;
  coordinates: { latitude: number | null; longitude: number | null } | null;
  website: string | null;
  cuisine: Entity | null;
  neighborhood: Entity | null;
}

export class GraphQL {
  constructor(
    private readonly request: APIRequestContext,
    private readonly token: string
  ) {}

  async query<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const response = await this.request.post('/graphql', {
      data: { query, variables },
      headers: { Authorization: `Bearer ${this.token}` },
    });
    const { data, errors } = await response.json();
    if (errors?.length) {
      throw new Error(errors.map((e: { message: string }) => e.message).join('\n'));
    }
    return data;
  }

  async createPost(input: {
    title: string;
    date?: number;
    summary?: string;
    /** Their names, as the admin's tags are */
    artists?: string[];
    status?: 'DRAFT' | 'PUBLISH';
  }) {
    const { createPost } = await this.query<{ createPost: Pick<Post, 'id' | 'title'> }>(
      `mutation ($input: CreatePostInput!) { createPost(input: $input) { id title } }`,
      // Drafts stay off the public site
      { input: { status: 'DRAFT', ...input } }
    );
    return createPost;
  }

  async post(id: string) {
    const { post } = await this.query<{ post: Post | null }>(
      `query ($id: String!) {
        post(id: $id) {
          id
          title
          featuredMedia { id destination ... on ImageUpload { crops { fileName width } } }
        }
      }`,
      { id }
    );
    return post;
  }

  async createArtist(name: string, fields: { excludeFromSearch?: boolean } = {}) {
    const { createArtist } = await this.query<{ createArtist: Entity }>(
      `mutation ($input: CreateArtistInput!) { createArtist(input: $input) { id name } }`,
      { input: { name, ...fields } }
    );
    return createArtist;
  }

  async createVenue(
    name: string,
    fields: {
      listingsUrl?: string;
      city?: string;
      state?: string;
      coordinates?: { latitude: number; longitude: number };
    } = {}
  ) {
    const { createVenue } = await this.query<{ createVenue: Entity }>(
      `mutation ($input: CreateVenueInput!) { createVenue(input: $input) { id name } }`,
      { input: { name, ...fields } }
    );
    return createVenue;
  }

  /** Removes a venue behind the admin's back, as someone deleting it in another tab would. */
  async removeVenue(id: string) {
    await this.query(`mutation ($ids: [String!]!) { removeVenue(ids: $ids) }`, { ids: [id] });
  }

  async venue(id: string) {
    const { venue } = await this.query<{ venue: Venue | null }>(
      `query ($id: String!) {
        venue(id: $id) {
          id
          name
          capacity
          coordinates { latitude longitude }
          excludeFromSearch
          permanentlyClosed
          featuredMedia { id }
        }
      }`,
      { id }
    );
    return venue;
  }

  async firstArtist() {
    const { artists } = await this.query<{ artists: Connection<Entity> }>(
      `{ artists(first: 1) { count edges { node { id name } } } }`
    );
    return artists.edges[0].node;
  }

  async artist(id: string) {
    const { artist } = await this.query<{ artist: Artist | null }>(
      `query ($id: String!) {
        artist(id: $id) { id name description excludeFromSearch featuredMedia { id } }
      }`,
      { id }
    );
    return artist;
  }

  async podcast(id: string) {
    const { podcast } = await this.query<{ podcast: Podcast | null }>(
      `query ($id: String!) { podcast(id: $id) { id title description image { id } audio { id } } }`,
      { id }
    );
    return podcast;
  }

  /** A video as if YouTube's import had added it, without thumbnails. */
  async createVideo(input: { title: string; slug: string; year: number }) {
    const { createVideo } = await this.query<{ createVideo: Video }>(
      `mutation ($input: CreateVideoInput!) { createVideo(input: $input) { id title slug year } }`,
      {
        input: {
          dataId: input.slug,
          dataPlaylistId: `e2e-${input.year}`,
          dataType: 'youtube#video',
          publishedAt: Date.UTC(input.year, 0, 1),
          // Optional in the schema, but the server requires it
          publishedISO: new Date(Date.UTC(input.year, 0, 1)).toISOString(),
          ...input,
        },
      }
    );
    return createVideo;
  }

  async video(id: string) {
    const { video } = await this.query<{ video: Video | null }>(
      `query ($id: String!) { video(id: $id) { id title slug year } }`,
      { id }
    );
    return video;
  }

  async siteSettings() {
    const { siteSettings } = await this.query<{ siteSettings: SiteSettings }>(
      `{ siteSettings { siteTitle tagline } }`
    );
    return siteSettings;
  }

  /** Puts general settings back, as a test that changes them must. */
  async updateSiteSettings(input: Partial<SiteSettings>) {
    await this.query(
      `mutation ($input: SiteSettingsInput!) { updateSiteSettings(input: $input) { __typename } }`,
      { input }
    );
  }

  async mediaCrops() {
    const { mediaSettings } = await this.query<{ mediaSettings: { crops: MediaCrop[] | null } }>(
      `{ mediaSettings { crops { name width height } } }`
    );
    return mediaSettings.crops ?? [];
  }

  /** Puts the crop sizes back, as a test that changes them must. */
  async updateMediaCrops(crops: MediaCrop[]) {
    await this.query(
      `mutation ($input: MediaSettingsInput!) { updateMediaSettings(input: $input) { __typename } }`,
      { input: { crops } }
    );
  }

  /** The newest image in the media library. */
  async firstImage() {
    const { uploads } = await this.query<{ uploads: Connection<Image> }>(
      `{ uploads(type: "image", first: 1) { count edges { node { id title ... on ImageUpload { caption } } } } }`
    );
    return uploads.edges[0].node;
  }

  async image(id: string) {
    const { media } = await this.query<{ media: Image | null }>(
      `query ($id: String!) { media(id: $id) { id title ... on ImageUpload { caption } } }`,
      { id }
    );
    return media;
  }

  /** Puts an image's caption back, as a test that changes it must. */
  async updateImageCaption(id: string, caption: string | null) {
    await this.query(
      `mutation ($id: String!, $input: UpdateMediaUploadInput!) { updateMediaUpload(id: $id, input: $input) { id } }`,
      { id, input: { caption } }
    );
  }

  async createShow(input: {
    title?: string;
    artists: string[];
    venue: string;
    schedule?: { localDate: string };
  }) {
    const { createShow } = await this.query<{ createShow: Pick<Show, 'id' | 'title'> }>(
      `mutation ($input: CreateShowInput!) { createShow(input: $input) { id title } }`,
      { input: { schedule: { localDate: '2026-05-10' }, ...input } }
    );
    return createShow;
  }

  /** A restaurant, with coordinates so that the server doesn't look it up with Google. */
  async createEstablishment(input: {
    title: string;
    description?: string;
    cuisine?: string;
    neighborhood?: string;
  }) {
    const { createEstablishment } = await this.query<{
      createEstablishment: Pick<Establishment, 'id' | 'title' | 'slug'>;
    }>(
      `mutation ($input: CreateEstablishmentInput!) {
        createEstablishment(input: $input) { id title slug }
      }`,
      {
        input: {
          type: 'RESTAURANT',
          coordinates: { latitude: 40.7145, longitude: -73.9565 },
          ...input,
        },
      }
    );
    return createEstablishment;
  }

  async createCuisine(name: string) {
    const { createCuisine } = await this.query<{ createCuisine: Entity }>(
      `mutation ($name: String!) { createCuisine(input: { name: $name }) { id name } }`,
      { name }
    );
    return createCuisine;
  }

  async createNeighborhood(name: string) {
    const { createNeighborhood } = await this.query<{ createNeighborhood: Entity }>(
      `mutation ($name: String!) { createNeighborhood(input: { name: $name }) { id name } }`,
      { name }
    );
    return createNeighborhood;
  }

  /** The IDs of what a search finds, the best match first. */
  async search(query: string) {
    const { search } = await this.query<{
      search: {
        fuzzy: boolean;
        artists: Connection<{ id: string }>;
        venues: Connection<{ id: string }>;
        establishments: Connection<{ id: string }>;
        shows: Connection<{ id: string }>;
        posts: Connection<{ id: string }>;
      };
    }>(
      `query ($query: String!) {
        search(query: $query) {
          fuzzy
          artists { edges { node { id } } }
          venues { edges { node { id } } }
          establishments { edges { node { id } } }
          shows { edges { node { id } } }
          posts { edges { node { id } } }
        }
      }`,
      { query }
    );
    const ids = ({ edges }: Pick<Connection<{ id: string }>, 'edges'>) =>
      edges.map(({ node }) => node.id);
    return {
      fuzzy: search.fuzzy,
      artists: ids(search.artists),
      venues: ids(search.venues),
      establishments: ids(search.establishments),
      shows: ids(search.shows),
      posts: ids(search.posts),
    };
  }

  async show(id: string) {
    const { show } = await this.query<{ show: Show | null }>(
      `query ($id: String!) { show(id: $id) { id title attended schedule { localDate localTime timeZone startsAt } venue { name } } }`,
      { id }
    );
    return show;
  }

  async user(id: string) {
    const { user } = await this.query<{ user: User | null }>(
      `query ($id: String!) { user(id: $id) { id name bio } }`,
      { id }
    );
    return user;
  }

  async establishment(id: string) {
    const { establishment } = await this.query<{ establishment: Establishment | null }>(
      `query ($id: String!) {
        establishment(id: $id) {
          id
          type
          title
          slug
          description
          city
          coordinates { latitude longitude }
          website
          cuisine { id name }
          neighborhood { id name }
        }
      }`,
      { id }
    );
    return establishment;
  }

  /**
   * Removes the records whose title or name starts with `prefix`.
   * Records that hold on to another go before it: shows before venues, and establishments before
   * cuisines and neighborhoods. Passkeys named with `prefix` go too, and with `unnamedPasskeys`,
   * those added without a name.
   */
  async removeMatching(prefix: string, { unnamedPasskeys = false } = {}) {
    const target = <T extends { id: string }>(
      field: string,
      selection: string,
      mutation: string,
      matches: (node: T) => boolean
    ) => ({
      field,
      selection,
      mutation,
      ids: (connection: Connection<unknown>) =>
        (connection as Connection<T>).edges
          .map(({ node }) => node)
          .filter(matches)
          .map(({ id }) => id),
    });

    const targets = [
      target<Pick<Show, 'id' | 'title' | 'venue'>>(
        'shows',
        'id title venue { name }',
        'removeShow',
        (show) => Boolean(show.title?.startsWith(prefix)) || show.venue.name.startsWith(prefix)
      ),
      target<Entity>('venues', 'id name', 'removeVenue', (venue) => venue.name.startsWith(prefix)),
      target<Entity>('artists', 'id name', 'removeArtist', (artist) =>
        artist.name.startsWith(prefix)
      ),
      target<Pick<Post, 'id' | 'title'>>('posts', 'id title', 'removePost', (post) =>
        post.title.startsWith(prefix)
      ),
      target<Pick<User, 'id' | 'name'>>('users', 'id name', 'removeUser', (user) =>
        Boolean(user.name?.startsWith(prefix))
      ),
      target<Pick<Podcast, 'id' | 'title'>>('podcasts', 'id title', 'removePodcast', (podcast) =>
        podcast.title.startsWith(prefix)
      ),
      target<Pick<Video, 'id' | 'title'>>('videos', 'id title', 'removeVideo', (video) =>
        video.title.startsWith(prefix)
      ),
      // The establishments go first, as what one has can't be deleted
      target<Pick<Establishment, 'id' | 'title' | 'cuisine' | 'neighborhood'>>(
        'establishments',
        'id title cuisine { name } neighborhood { name }',
        'removeEstablishment',
        (establishment) =>
          establishment.title.startsWith(prefix) ||
          Boolean(establishment.cuisine?.name.startsWith(prefix)) ||
          Boolean(establishment.neighborhood?.name.startsWith(prefix))
      ),
      target<Entity>('cuisines', 'id name', 'removeCuisine', (cuisine) =>
        cuisine.name.startsWith(prefix)
      ),
      target<Entity>('neighborhoods', 'id name', 'removeNeighborhood', (neighborhood) =>
        neighborhood.name.startsWith(prefix)
      ),
    ];

    // GraphQL caps how many root and paged fields one operation can ask for, so the search runs in
    // batches under the limit no matter how many kinds of records are added here
    const batchSize = 8;
    const batches: (typeof targets)[] = [];
    for (let i = 0; i < targets.length; i += batchSize) {
      batches.push(targets.slice(i, i + batchSize));
    }
    const results = await Promise.all(
      batches.map((batch) =>
        this.query<Record<string, Connection<unknown>>>(
          `query ($search: String) {
            ${batch
              .map(
                ({ field, selection }) =>
                  `${field}(search: $search, first: 500) { count edges { node { ${selection} } } }`
              )
              .join('\n')}
          }`,
          { search: prefix }
        )
      )
    );
    const found: Record<string, Connection<unknown>> = Object.assign({}, ...results);

    for (const { field, mutation, ids } of targets) {
      const removing = ids(found[field]);
      if (removing.length === 0) {
        continue;
      }
      const result = await this.query<Record<string, boolean>>(
        `mutation ($ids: [String!]!) { ${mutation}(ids: $ids) }`,
        { ids: removing }
      );
      if (!result[mutation]) {
        throw new Error(`${mutation} failed for ${removing.join(', ')}`);
      }
    }

    // The test admin only has the passkeys tests added, so one an earlier run added without its
    // name is removed before a run. A test's own cleanup leaves those, as one can be a passkey test
    // that's still going in another worker.
    for (const passkey of await this.passkeys()) {
      if (passkey.name === null ? unnamedPasskeys : passkey.name.startsWith(prefix)) {
        await this.removePasskey(passkey.id);
      }
    }
  }

  async passkeys(): Promise<Passkey[]> {
    const response = await this.request.get('/auth/passkeys', {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    const { passkeys, error } = await response.json();
    if (!passkeys) {
      throw new Error(`Listing passkeys failed: ${error ?? response.status()}`);
    }
    return passkeys;
  }

  async removePasskey(id: string) {
    const response = await this.request.delete(`/auth/passkeys/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!response.ok()) {
      throw new Error(`Removing passkey ${id} failed: ${response.status()}`);
    }
  }
}
