-- Even the shortest words can be a band's whole name. Keep English stemming
-- for posts and episodes, but give the stemmer no list of words to discard.
CREATE TEXT SEARCH DICTIONARY site_english_stem (
  TEMPLATE = pg_catalog.snowball,
  LANGUAGE = english
);
CREATE TEXT SEARCH CONFIGURATION site_prose (COPY = pg_catalog.english);
ALTER TEXT SEARCH CONFIGURATION site_prose
  ALTER MAPPING REPLACE pg_catalog.english_stem WITH site_english_stem;
