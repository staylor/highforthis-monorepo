import { sql, type SqlStatement } from 'remix/data-table';

import db from './db.ts';

// The site's search, in Postgres. It has three steps, and Elasticsearch has the same ones:
//
// 1. Make a document of each record: the few pieces of text it can be found by (`documents`).
// 2. Analyze the text: turn it into words that compare as equal when a reader would say they are
//    (`words`), and the words into a `tsvector`, the set that a search looks them up in.
// 3. Match and rank: find the documents with every word that was typed, the best ones first
//    (`exactMatches`), or failing that the ones spelled most like it (`closeMatches`).
//
// It reads the tables as they are, so a change is found as soon as it's saved. There's no index of
// the documents, which would be a second copy to keep up to date: on 2026-12-16 there were about
// 1,650, and going through them all took 12 ms. An index (GIN, over a saved `tsvector` column) is
// worth having once there are enough of them for that to be slow.

/** The kinds of record a search finds */
const SEARCHED = ['artist', 'venue', 'show', 'video', 'post', 'podcast'] as const;
type Searched = (typeof SEARCHED)[number];

/** What a search found: the IDs of each kind of record, the best match first */
export interface Found {
  /** Whether nothing had every word that was typed, and these are only spelled like it */
  fuzzy: boolean;
  ids: Record<Searched, string[]>;
}

// Typing more than this finds nothing more, and comparing spellings takes longer the more there is
const MAX_LENGTH = 100;

// How alike a misspelled name has to be, from 0 to 1. A typo leaves a long name nearly whole, but
// can spoil most of a short one's runs of three letters: "Galcatic" is 0.38 like "Galactic". Every
// artist and venue was tried with two typos each, and this cut-off kept the right name for 979 of
// the 1,022. Of 17 things the site has nothing on, it turned away 11, such as "pizza". The other
// six found a name that's only a guess, as "tickets" finds Deer Tick.
const ALIKE = 0.35;
// Of the names that are alike enough, only those about as near as the nearest
const NEAREST = 0.9;

/**
 * Text as lowercase words with a space between them, without accents or punctuation. What's typed
 * and what's searched both go through this, so "umphreys mcgee" is Umphrey's McGee, "borns" is
 * BØRNS, and "Mumford and Sons" is Mumford & Sons.
 */
const words = (text: SqlStatement) => sql`
  trim(regexp_replace(
    regexp_replace(replace(lower(unaccent(${text})), '''', ''), '[&+]', ' and ', 'g'),
    '[^[:alnum:]]+', ' ', 'g'
  ))`;

/**
 * What was typed, as queries. Each word also finds the longer ones it starts (`:*`), and a document
 * needs them all (`&`): "frank oc" is `frank:* & oc:*`. The `simple` query has the words as they
 * are, for names. The `english` one has their stems, for prose, where "albums" should find "album",
 * and leaves out words like "the", which would be all of The Who. With no words to look for, as for
 * "!!!", both are null and match nothing.
 */
const asked = (text: string) => sql`
  asked as materialized (
    select words, to_tsquery('simple', terms) as names, to_tsquery('english', terms) as prose
    from (
      select words, replace(words, ' ', ':* & ') || ':*' as terms
      from (select nullif(${words(sql`${text}::text`)}, '') as words) typed
    ) terms
  )`;

/**
 * Every record the public can see, as the text it's found by: its name, where and when it was, and
 * what's written about it. `weight` orders the ones that match equally well: the artists and venues
 * with the most shows, and the newest of everything else.
 *
 * A show goes by who played, and has its venue, city and year, so "phoenix toronto 2025" finds one.
 * Every word has to be in the name and place, or in the prose, so a post's prose has the artists it's
 * tagged with too: a search can have one of them and a word of the post's.
 * Drafts aren't here, nor a show's notes, which only an admin sees, nor the artists and venues
 * marked to exclude from search. Their shows are.
 */
const documents = sql`
  documents as materialized (
    select type, id, weight, ${words(sql`name`)} as name, ${words(sql`place`)} as place,
      ${words(sql`prose`)} as prose
    from (
      select 'artist' as type, a.id, a.name, '' as place, '' as prose,
        count(sa."showId")::float8 as weight
      from "Artist" a left join "ShowArtist" sa on sa."artistId" = a.id
      where not a."excludeFromSearch"
      group by a.id

      union all
      select 'venue', v.id, v.name, concat_ws(' ', v.city, v.state), '', count(s.id)
      from "Venue" v left join "Show" s on s."venueId" = v.id
      where not v."excludeFromSearch"
      group by v.id

      union all
      select 'show', s.id,
        concat_ws(' ', s.title, string_agg(a.name, ' ' order by sa."position")),
        concat_ws(' ', v.name, v.city, v.state, extract(year from s."localDate")), '',
        extract(epoch from s."localDate")
      from "Show" s
      join "Venue" v on v.id = s."venueId"
      left join "ShowArtist" sa on sa."showId" = s.id
      left join "Artist" a on a.id = sa."artistId"
      group by s.id, v.id

      union all
      select 'video', id, title, year::text, '', extract(epoch from "publishedAt")
      from "Video"

      union all
      select 'post', p.id, p.title, coalesce(string_agg(a.name, ' '), ''),
        concat_ws(' ', p.title, string_agg(a.name, ' '), p.summary, p."contentBody"),
        extract(epoch from p.date)
      from "Post" p
      left join "PostArtist" pa on pa."postId" = p.id
      left join "Artist" a on a.id = pa."artistId"
      where p.status = 'PUBLISH'
      group by p.id

      union all
      select 'podcast', id, title, '', concat_ws(' ', title, description),
        extract(epoch from "createdAt")
      from "Podcast"
    ) records
  )`;

/**
 * The documents with every word that was typed. First the one whose whole name it is, then the ones
 * with every word in their name, so a band called Phoenix comes before the shows in Phoenix. Posts
 * and episodes then go by how much they say about it (`ts_rank`).
 */
const exactMatches = (text: string) => sql`
  with ${asked(text)}, ${documents}, vectors as materialized (
    select type, id, weight, name, to_tsvector('simple', name) as names,
      to_tsvector('simple', place) as places, to_tsvector('english', prose) as prose
    from documents
  )
  select type, id
  from vectors, asked
  where (vectors.names || places) @@ asked.names or vectors.prose @@ asked.prose
  order by name = words desc, vectors.names @@ asked.names desc,
    ts_rank(vectors.prose, asked.prose) desc, weight desc, id`;

/**
 * The documents spelled most like what was typed. `word_similarity` compares it with the part of
 * the name it's most like, so "brookyln" is as near to Brooklyn Steel as to Brooklyn Bowl.
 */
const closeMatches = (text: string) => sql`
  with ${asked(text)}, ${documents}, scored as (
    select type, id, weight, word_similarity(words, concat_ws(' ', name, place)) as alike
    from documents, asked
  )
  select type, id
  from scored
  where alike >= greatest(${ALIKE}::real, (select max(alike) from scored) * ${NEAREST}::real)
  order by alike desc, weight desc, id`;

async function find(statement: SqlStatement) {
  const { rows = [] } = await db.exec(statement);
  return rows as { type: Searched; id: string }[];
}

/** Finds the records that match what was typed, or the nearest in spelling when none do */
export async function searchSite(query: string): Promise<Found> {
  const text = query.trim().slice(0, MAX_LENGTH);
  const exact = text ? await find(exactMatches(text)) : [];
  const fuzzy = text !== '' && exact.length === 0;
  const matches = fuzzy ? await find(closeMatches(text)) : exact;

  const ids = Object.fromEntries(SEARCHED.map((type) => [type, []])) as unknown as Found['ids'];
  for (const { type, id } of matches) {
    ids[type].push(id);
  }
  return { fuzzy: fuzzy && matches.length > 0, ids };
}
