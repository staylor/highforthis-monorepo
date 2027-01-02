import { sql, type SqlStatement } from 'remix/data-table';

import db from './db.ts';

// The site's search, in Postgres. It has three steps, and Elasticsearch has the same ones:
//
// 1. Make a document of each record: the few pieces of text it can be found by (`documents`).
// 2. Analyze the text: turn it into words that compare as equal when a reader would say they are
//    (`words`), and the words into a `tsvector`, the set that a search looks them up in.
// 3. Match and rank: find the documents with every word that was typed, the best ones first
//    (`exact`), or failing that the ones spelled most like it (`scored`).
//
// It reads the tables as they are, so a change is found as soon as it's saved. There's no index of
// the documents, which would be a second copy to keep up to date: on 2026-12-16 there were about
// 1,650, and going through them all took 12 ms. An index (GIN, over a saved `tsvector` column) is
// worth having once there are enough of them for that to be slow.

type Searched = 'artist' | 'venue' | 'establishment' | 'show' | 'video' | 'post' | 'podcast';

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
// the 1,022. Of 17 things the site had nothing on, it turned away 11. The other six found a name
// that's only a guess, as "tickets" finds Deer Tick.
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
 * needs them all (`&`): "frank oc" is `frank:* & oc:*`. The `names` query has the words as they
 * are. The `prose` one has their stems, so "albums" finds "album", and leaves out filler like "of"
 * and "the", which a post needn't have to be what's looked for. A search that's all filler, as "The
 * Who" is, has to be in the prose as a phrase: nearly every post has a "the" and a "who" somewhere.
 * `config` is what the prose is read with, to go with the query. With no words to look for, as for
 * "!!!", the queries are null and match nothing.
 */
const asked = (text: string) => sql`
  asked as materialized (
    select words, to_tsquery('simple', terms) as names,
      case when filler then phraseto_tsquery('site_prose', words)
        else to_tsquery('english', terms) end as prose,
      (case when filler then 'site_prose' else 'english' end)::regconfig as config
    from (
      select words, terms, numnode(to_tsquery('english', terms)) = 0 as filler
      from (
        select words, replace(words, ' ', ':* & ') || ':*' as terms
        from (select nullif(${words(sql`${text}::text`)}, '') as words) typed
      ) terms
    ) terms
  )`;

/**
 * Every record the public can see, as the text it's found by: its name, where and when it was, and
 * what's written about it. `weight` orders the ones that match equally well: the artists and venues
 * with the most shows, and the newest of everything else.
 *
 * A show goes by who played, and has its venue, city and year, so "phoenix toronto 2025" finds one.
 * A restaurant or a bar has its cuisine and neighborhood, so "pizza williamsburg" finds one.
 * Every word has to be in the name and place, or in the prose, so a post's prose has the artists it's
 * tagged with too: a search can have one of them and a word of the post's. An establishment's has its
 * name, cuisine and neighborhood with its description, for the same reason.
 * Drafts aren't here, nor a show's notes, which only an admin sees, nor the artists and venues
 * marked to exclude from search. Their shows are.
 */
const documents = (includeVideos: boolean) => sql`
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
      select 'establishment', e.id, e.title, concat_ws(' ', c.name, n.name, e.city, e.state),
        concat_ws(' ', e.title, c.name, n.name, e.description), extract(epoch from e."createdAt")
      from "Establishment" e
      left join "Cuisine" c on c.id = e."cuisineId"
      left join "Neighborhood" n on n.id = e."neighborhoodId"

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
      from "Video" where ${includeVideos}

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
    where (select words is not null from asked)
  )`;

/**
 * Make the documents once, even for a miss. Only when nothing matches every word does Postgres
 * compare spellings. `word_similarity` compares the query to the part of a name it's most like, so
 * "brookyln" is as near to Brooklyn Steel as to Brooklyn Bowl.
 * An establishment goes by its name alone here. So many share a neighborhood that "wine", which is
 * a little like Williamsburg, would find a third of them.
 *
 * A whole name comes first, then a match on the name alone (Phoenix before shows in Phoenix).
 * Posts and episodes then go by how much they say about it. When only spellings matched, the
 * closest comes first. The ID breaks ties the same way on every page.
 */
const ranked = (text: string, includeVideos: boolean) => sql`
  with ${asked(text)}, ${documents(includeVideos)}, vectors as materialized (
    select type, id, weight, name, to_tsvector('simple', name) as names,
      to_tsvector('simple', place) as places, to_tsvector((select config from asked), prose) as prose
    from documents
  ), exact as materialized (
    select type, id, weight, name = words as whole, vectors.names @@ asked.names as named,
      ts_rank(vectors.prose, asked.prose) as score
    from vectors, asked
    where (vectors.names || places) @@ asked.names or vectors.prose @@ asked.prose
  ), scored as materialized (
    select type, id, weight, word_similarity(words, case type
      when 'establishment' then name else concat_ws(' ', name, place) end) as alike
    from documents, asked
    where not exists (select 1 from exact)
  )
  select type, id, fuzzy from (
    select type, id, false as fuzzy, whole, named, score, weight from exact
    union all
    select type, id, true, null, null, alike, weight from scored
    where alike >= greatest(${ALIKE}::real, (select max(alike) from scored) * ${NEAREST}::real)
  ) matches
  order by whole desc, named desc, score desc, weight desc, id`;

/** Finds the records that match what was typed, or the nearest in spelling when none do */
export async function searchSite(query: string, includeVideos = true): Promise<Found> {
  const text = query.trim().slice(0, MAX_LENGTH);
  const ids: Found['ids'] = {
    artist: [],
    venue: [],
    establishment: [],
    show: [],
    video: [],
    post: [],
    podcast: [],
  };
  if (!text) return { fuzzy: false, ids };

  const { rows = [] } = await db.exec(ranked(text, includeVideos));
  const matches = rows as { type: Searched; id: string; fuzzy: boolean }[];
  for (const { type, id } of matches) {
    ids[type].push(id);
  }
  return { fuzzy: matches[0]?.fuzzy ?? false, ids };
}
