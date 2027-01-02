import { expect, test } from '../support/test.ts';

// What a search matches and how it ranks is SQL (graphql/src/database/full-text.ts), so only a
// database can say. Each test names its records with words of its own, beside the seed's.

test('finds a name without its accents and punctuation, and by the start of a word', async ({
  graphql,
  prefix,
}) => {
  const artist = await graphql.createArtist(`${prefix} Zølta Quarrow's Band & Friends`);

  for (const typed of [
    "Zølta Quarrow's Band & Friends",
    'zolta quarrows band and friends',
    'friends zolta',
    'zolt quarr',
  ]) {
    expect(await graphql.search(typed), typed).toMatchObject({
      fuzzy: false,
      artists: [artist.id],
    });
  }
  // Every word has to be there
  expect((await graphql.search('zolta quarrow orchestra')).fuzzy).toBe(true);
});

test('finds a show by who played, where and when, and names before places', async ({
  graphql,
  prefix,
}) => {
  const band = await graphql.createArtist(`${prefix} Velmora`);
  const other = await graphql.createArtist(`${prefix} Opener`);
  const hall = await graphql.createVenue(`${prefix} Hall`, { city: 'Tarnwick' });
  const namesake = await graphql.createVenue(`${prefix} Velmora Theatre`);
  const show = (artist: string, venue: string, localDate: string) =>
    graphql.createShow({ artists: [artist], venue, schedule: { localDate } });
  const older = await show(band.id, hall.id, '2018-03-01');
  const newer = await show(band.id, hall.id, '2019-03-01');
  // The newest, but only its venue has the name
  const elsewhere = await show(other.id, namesake.id, '2020-03-01');

  const { artists, venues, shows } = await graphql.search('velmora');
  expect(artists).toEqual([band.id]);
  expect(venues).toEqual([namesake.id]);
  expect(shows).toEqual([newer.id, older.id, elsewhere.id]);

  expect((await graphql.search('velmora tarnwick 2018')).shows).toEqual([older.id]);
});

test('finds a place by its name, its cuisine and neighborhood, and what’s said of it', async ({
  graphql,
  prefix,
}) => {
  const cuisine = await graphql.createCuisine(`${prefix} Brambleware`);
  const neighborhood = await graphql.createNeighborhood(`${prefix} Oxenmere`);
  const described = await graphql.createEstablishment({
    title: `${prefix} Tindlewick`,
    description: 'Get the smoked parsnips',
    cuisine: cuisine.id,
    neighborhood: neighborhood.id,
  });
  // Without a cuisine or a neighborhood, and newer, but only its name has the word
  const named = await graphql.createEstablishment({ title: `${prefix} Oxenmere Grill` });

  for (const typed of ['tindlew', 'brambleware oxenmere', 'parsnip', 'oxenmere parsnips']) {
    expect(await graphql.search(typed), typed).toMatchObject({
      fuzzy: false,
      establishments: [described.id],
    });
  }
  expect((await graphql.search('oxenmere')).establishments).toEqual([named.id, described.id]);
  expect(await graphql.search('tindlewikc')).toMatchObject({
    fuzzy: true,
    establishments: [described.id],
  });
});

test('finds the nearest name to one that’s misspelled', async ({ graphql, prefix }) => {
  const artist = await graphql.createArtist(`${prefix} Marigold Thunderhens`);

  const found = await graphql.search('marigold thunderhesn');
  expect(found.fuzzy).toBe(true);
  expect(found.artists).toEqual([artist.id]);
  expect(await graphql.search('marigold thunderhens')).toMatchObject({
    fuzzy: false,
    artists: [artist.id],
  });
});

test('an exact video match only rules out spelling suggestions on devices that play videos', async ({
  graphql,
  prefix,
}) => {
  const artist = await graphql.createArtist(`${prefix} Wanderwillow`);
  await graphql.createVideo({
    title: `${prefix} Wanderwilow`,
    slug: `e2e-${prefix.slice(-8)}-wanderwilow`,
    year: 2026,
  });
  // A page of artists still counts videos. TV leaves them out of the search altogether.
  const result = await graphql.query(`{
    all: search(query: "wanderwilow") { ...matches }
    tv: search(query: "wanderwilow", includeVideos: false) { ...matches }
  }
  fragment matches on SearchResults {
    fuzzy
    artists { edges { node { id } } }
    videos(first: 0) { count }
  }`);
  expect(result).toEqual({
    all: { fuzzy: false, artists: { edges: [] }, videos: { count: 1 } },
    tv: { fuzzy: true, artists: { edges: [{ node: { id: artist.id } }] }, videos: { count: 0 } },
  });
});

test('finds The Who in prose as a phrase, and not its two words anywhere', async ({
  graphql,
  prefix,
}) => {
  const post = (title: string, summary: string) =>
    graphql.createPost({ title: `${prefix} ${title}`, summary, status: 'PUBLISH' });
  const match = await post('Encore', 'Recordings of The Who at Thornvale');
  const other = await post('Another night', 'The whole crowd, and the band who played for them');
  const { posts } = await graphql.search('the who');
  expect(posts).toContain(match.id);
  expect(posts).not.toContain(other.id);
});

test('finds a post without the filler words that were typed', async ({ graphql, prefix }) => {
  const post = await graphql.createPost({
    title: `${prefix} Encore`,
    summary: 'Quillmoor album review',
    status: 'PUBLISH',
  });
  expect(await graphql.search('a review of the quillmoor albums')).toMatchObject({
    fuzzy: false,
    posts: [post.id],
  });
});

test('finds a post by other forms of the words in it, and no drafts', async ({
  graphql,
  prefix,
}) => {
  const post = { summary: 'Recordings of glimmerfolk weather' };
  const published = await graphql.createPost({
    ...post,
    title: `${prefix} Published`,
    status: 'PUBLISH',
  });
  await graphql.createPost({ ...post, title: `${prefix} Draft` });

  // Signed in as an admin, who does see drafts in the admin's lists
  expect((await graphql.search('glimmerfolk recorded')).posts).toEqual([published.id]);
});

test('finds a post by its artists and its words together', async ({ graphql, prefix }) => {
  const { name } = await graphql.createArtist(`${prefix} Ondelle`);
  const post = await graphql.createPost({
    title: `${prefix} Untitled`,
    summary: 'Notes from the fernhollow sessions',
    artists: [name],
    status: 'PUBLISH',
  });

  // The artist is only a tag on it: neither the title nor the summary has the name
  expect(await graphql.search('ondelle fernhollow')).toMatchObject({
    fuzzy: false,
    posts: [post.id],
  });
});

test('leaves out an artist that’s excluded from search, but not their shows', async ({
  graphql,
  prefix,
}) => {
  const artist = await graphql.createArtist(`${prefix} Pellucidar`, { excludeFromSearch: true });
  const venue = await graphql.createVenue(`${prefix} Hall`);
  const show = await graphql.createShow({ artists: [artist.id], venue: venue.id });

  expect(await graphql.search('pellucidar')).toMatchObject({ artists: [], shows: [show.id] });
});

test('finds nothing for what has no words in it', async ({ graphql }) => {
  for (const typed of ['', '!!!', ":* | '"]) {
    expect(await graphql.search(typed), typed).toEqual({
      fuzzy: false,
      artists: [],
      venues: [],
      establishments: [],
      shows: [],
      posts: [],
    });
  }
});
