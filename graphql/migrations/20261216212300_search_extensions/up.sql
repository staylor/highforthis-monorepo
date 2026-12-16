-- The two extensions the site's search uses (src/database/full-text.ts). Both come with Postgres.
-- `unaccent` takes the accents off letters, so "Beyonce" finds Beyoncé. `pg_trgm` says how alike two
-- pieces of text are from the runs of three letters they share, which finds a name that's misspelled.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
