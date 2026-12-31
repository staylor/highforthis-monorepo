# @highforthis/graphql

GraphQL API server for High For This, built with Apollo Server, Remix's Fetch API server packages, and PostgreSQL through `remix/data-table`.

## Stack

- **[Apollo Server](https://www.apollographql.com/docs/apollo-server/)** — GraphQL server
- **[Remix](https://remix.run/)** — HTTP server: `remix/node-fetch-server` and `remix/router`, with Remix's CORS and compression middleware, and `remix/form-data-parser` for uploads
- **[`remix/data-table`](https://github.com/remix-run/remix/tree/main/packages/data-table)** — queries and writes, with `pg`, and the SQL migrations that make the tables
- **JWT** — Sign-in with a password (`bcryptjs`) or a passkey (`@simplewebauthn/server`), and a session token signed with `jsonwebtoken`

## Setup

From the monorepo root, `pnpm bootstrap` sets everything up, and `pnpm dev` starts GraphQL with the web app. See the [root README](../README.md#setup).

Bootstrap installs PostgreSQL 18 from the `Brewfile`, creates `graphql/.env` from [`.env.example`](.env.example), and runs `pnpm db:setup`. That creates the database if it's missing, applies the [migrations](#migrations), and loads `dump/highforthis-seed.dump` into an empty database. It's safe to run again; existing data is kept. The seed has no users: `pnpm db:admin` creates an admin to sign in with locally, using the end-to-end tests' credentials in `e2e/.env`.

`DATABASE_URL` connects as your macOS user, which Homebrew's Postgres sets up as a superuser with no password. Loading the seed needs a superuser, because the restore disables foreign key triggers.

### Migrations

The tables come from the SQL migrations in [`migrations/`](migrations). `pnpm db:migrate` applies the ones a database hasn't had, through [`remix db migrate`](https://github.com/remix-run/remix/tree/main/packages/data-table#migrations) and the settings in [`remix.json`](remix.json), and Railway's pre-deploy command runs it against production before a new version starts.

Each migration is a directory named for when it was written and what it does, such as `20261123000000_baseline`, with an `up.sql` and, if it can be undone, a `down.sql`. It runs in a transaction, and the `data_table_migrations` table records it with a checksum of its `up.sql`. `db:migrate` stops if a migration that has run has changed since, so once one has reached production, a change to the tables is a new migration.

To change the tables:

1. Add `migrations/<UTC time>_<what it does>/up.sql`, named with a 14-digit time like the others so the migrations sort in order: `date -u +%Y%m%d%H%M%S` prints one. Add a `down.sql` that undoes it, too.
2. Run `pnpm db:migrate`. To change a migration that hasn't reached production, `pnpm db:rollback` undoes it first.
3. Describe the change in [`src/database/tables.ts`](src/database/tables.ts), which queries use, and run `pnpm db:check`. It compares `tables.ts` with the database's tables, columns, types, nullability and primary keys, and CI runs it on a database it has just migrated.
4. If the change is to a table the seed fills, run `pnpm db:dump`, so `db:setup` and `db:reset` can load the seed into the new tables.

The first migration, `20261123000000_baseline`, makes the tables as `prisma db push` left them. A database `prisma db push` built, such as production's, already has them, so there it only records itself.

### Environment Variables

In development (`pnpm dev`), only `DATABASE_URL` is needed. Everything else is optional, and a feature that needs a missing value fails with a message naming it. Outside development, the server won't start without the required ones.

| Variable                          | Required in production | Description                                                        |
| --------------------------------- | ---------------------- | ------------------------------------------------------------------ |
| `DATABASE_URL`                    | Yes                    | PostgreSQL connection string                                       |
| `TOKEN_SECRET`                    | Yes                    | Signs login tokens (development has a default)                     |
| `GCS_BUCKET`                      | Yes                    | Google Cloud Storage bucket for uploads                            |
| `GCS_CLIENT_EMAIL`                | Yes                    | GCS service account email                                          |
| `GCS_PRIVATE_KEY`                 | Yes                    | GCS service account private key                                    |
| `YOUTUBE_API_KEY`                 | Yes                    | YouTube Data API key, for the video import job                     |
| `GRAPHQL_PORT`                    |                        | The port the server listens on (8081)                              |
| `PASSWORD_LOGIN_ENABLED`          |                        | `false` turns off signing in with a password (`true`)              |
| `WEBAUTHN_RP_ID`                  |                        | The passkeys' relying party: the site's domain (`localhost`)       |
| `WEBAUTHN_ORIGIN`                 |                        | The origin passkeys are used from (`http://localhost:3000`)        |
| `WEBAUTHN_RP_NAME`                |                        | The name a passkey prompt shows (`High For This Admin`)            |
| `GCS_DELETE_REMOVED_MEDIA`        |                        | `true` deletes removed uploads' and old maps' files (`false`)      |
| `APPLE_MUSIC_KEY_ID`              |                        | MusicKit key ID, for album covers and artist data                  |
| `APPLE_MUSIC_TEAM_ID`             |                        | Apple Developer team ID                                            |
| `APPLE_MUSIC_PRIVATE_KEY`         |                        | MusicKit private key (the .p8 file's contents)                     |
| `GOOGLE_MAPS_GEOLOCATION_API_KEY` |                        | Google key for geocoding addresses (server only)                   |
| `TICKETMASTER_API_KEY`            |                        | Ticketmaster Discovery API key for venue listings                  |

A private key can be written on one line, with its line breaks as `\n`, or on several in quotes. The [root README](../README.md#passkey-authentication) has production's passkey settings.

### Refresh from production

Replace the local database with a fresh production snapshot:

```bash
# One-time Railway CLI setup
railway login
railway link

# From the monorepo root
pnpm db:refresh
```

The command reads the public database URL from the Railway `Postgres` service in
the `production` environment, writes an ignored snapshot to
`graphql/dump/latest-production.dump`, replaces the local `public` schema, and
applies the branch's migrations that production hasn't had. It refuses to reset a
`DATABASE_URL` whose host is not loopback.

If the Railway database service has a different name, set
`RAILWAY_DATABASE_SERVICE`. You can bypass Railway discovery with an explicit
`PRODUCTION_DATABASE_URL`:

```bash
RAILWAY_DATABASE_SERVICE=database pnpm db:refresh
PRODUCTION_DATABASE_URL='postgresql://…' pnpm db:refresh
```

## Development

```bash
pnpm dev
# Server starts at http://localhost:8081/graphql
```

Node runs the TypeScript source through `remix/node-tsx` and restarts on changes (`node --watch`), as web does. Run `pnpm dev` from the monorepo root to start the web app too.

Imports follow Node's resolution, as in the other workspaces: they name their files with `.ts` extensions, and `package.json`'s `imports` map `#/*` to `src/*` and `#types/*` to the generated `types/*`. The tools run the same way (`pnpm tools:script:dev tools/<script>.ts`).

## Production

```bash
# Build
pnpm build

# Start
pnpm start
```

`build` bundles with esbuild to `dist/index.js`. `start` runs the bundled server with Node.

The server keeps 10 connections to Postgres open between requests and opens up to 20 (`src/database/db.ts`), so a request seldom waits for one to open or come free. The tools that run a job (`apple-music.ts`, `youtube.ts`, `shows.ts`, `listings-urls.ts`) use the server's pool. `db:check`, `db:e2e-admin` and `db:reset-admin-password` use `pg`'s own, which closes a connection after 10 idle seconds.

## Venue map previews

Saving a venue in production draws the map at its coordinates (`src/jobs/venue-maps.ts`), saves it in the uploads bucket, and then records its folder in `Venue.mapPreviewPath`. When the server starts, and at 3:15 a.m. site time, one database query finds the venues without a current preview and prepares them. That covers failures, a server that stopped halfway and changes made outside the admin. Development and tests never write to the bucket.

Each location has a `light.webp` and a `dark.webp` under `maps/venue/v<version>/<latitude>,<longitude>/`. Coordinates are rounded to five decimal places, so venues at the same location share previews. Images are immutable. Bump `VENUE_MAP_VERSION` in `shared/src/venue-map.ts` when changing how they're drawn: each venue keeps its old preview until the new one is saved.

GraphQL answers null for a venue without a preview, or whose preview is of somewhere it has moved from. Until it has one, its page on the [site](../web/README.md) has a link to the maps app and no map.

## The shows' and places' maps

The site's map of the shows starts with a picture of it, for each of four widths of the page in light and dark. In production, `src/jobs/shows-map.ts` runs as the server starts, every five minutes, and right after shows are imported or any show, venue or establishment is saved or deleted. Each server draws one map at a time and combines edits that arrive during a draw. It checks for missing pictures again after five minutes. The eight AVIF pictures go into an immutable folder at `maps/shows/<drawing>/<frame>/<theme>.avif` in the uploads bucket. Development and tests never write to the bucket.

Publishing and removing pictures take turns across servers using a PostgreSQL lock on `MapPreview`. A server draws outside the lock and checks that the preview hasn't changed before it saves the pictures. With `GCS_DELETE_REMOVED_MEDIA` on, old folders stay for at least 15 minutes so pages rendered just before a change can still load. When the last pin disappears, an empty path records the start of that grace period across restarts. The API returns null for that map.

The maps of the restaurants and bars are made the same way: all of them, the restaurants and the bars, at `maps/places/<all, eats or drinks>/<drawing>/<frame>/<theme>.avif`.

GraphQL serves each saved preview from `mapPreview(map: SiteMap!)`, and the [site](../web/README.md) compares its drawing hash with the live pins so an out-of-date preview is never shown while a new one is being drawn.

They're drawn in a process of their own, as drawing takes hundreds of megabytes that a process keeps. Raise `SHOWS_MAP_VERSION` in `shared/src/areas.ts` when changing how they're drawn.

## Video posters

Every four hours, and when an admin presses “Import from YouTube” on the videos page, the YouTube import (`src/jobs/youtube.ts`) runs. After it, `src/jobs/video-posters.ts` saves the posters of new videos in the uploads bucket, and then records their folder in `Video.posterPath`. It does the same when the server starts. YouTube keeps a picture's address when a channel replaces it, so the job asks about each video with the ETag of the picture it has. YouTube answers 304 for one that hasn't changed, and nothing is downloaded. Development and tests never write to the bucket.

A folder is `posters/v<version>/<YouTube ID>/<shape>/<picture>-<ETag>/`, with a WebP for each width. The shape is `upright` for a video that's 9:16 or narrower, and otherwise `wide-` and the video's width over its height, such as `wide-1.78`. A poster is the middle of YouTube's picture in the video's own shape, without the black bars or blurred sides around it. The images are immutable: a replaced picture gets a folder of its own. Bump `VERSION` in `video-posters.ts` when changing how they're made.

GraphQL answers null for a video without a poster, or whose posters are of another YouTube ID or shape, and [web](../web/README.md) shows YouTube's own picture. The apps always do.

## Search

The site's search is the `search` query, and it runs in Postgres ([`src/database/full-text.ts`](src/database/full-text.ts)). Each search makes a short document of every public record from the tables as they are, and finds the ones with every word that was typed. When there are none, the same SQL statement reuses those documents to find the names spelled most like it. `unaccent` and `pg_trgm`, which the migrations turn on, take the accents off and compare the spellings.

- **There's no index** to build or keep up to date, so a saved change is found at once. Going through about 1,650 documents takes 12 ms. If there are ever enough that it's slow, save each record's `tsvector` in a column and add a GIN index to it.
- **What's left out:** drafts, a show's notes, and the artists and venues marked to exclude from search, though not their shows. It's the same for an admin. The TV apps send `includeVideos: false` so a video alone can't rule out spelling suggestions.
- **To search something new**, add it to `documents`, with its name in `name`, and where it is or who it's about in `place`. Text to read goes in `prose`, where a search also finds other forms of a word. Filler like “of” and “the” doesn't have to be there, unless it's all that was typed, as in “The Who”. Then the whole phrase does, which takes the `site_prose` text search configuration: Postgres's `english` one without its list of words to leave out.
- **Its tests** are in [`e2e/tests/search.spec.ts`](../e2e/tests/search.spec.ts), since only a database can say what the SQL finds.

## Scripts

| Script                                | Description                                                   |
| ------------------------------------- | ------------------------------------------------------------- |
| `pnpm dev`                            | Start in development with watch mode                          |
| `pnpm build`                          | Bundle for production                                         |
| `pnpm start`                          | Start the production server                                   |
| `pnpm db:migrate`                     | Apply the migrations the database hasn't had                  |
| `pnpm db:status`                      | List the migrations and whether each has run                  |
| `pnpm db:rollback`                    | Undo the newest migration                                     |
| `pnpm db:check`                       | Compare `src/database/tables.ts` with the database            |
| `pnpm db:dump`                        | Dump database to seed file                                    |
| `pnpm db:refresh`                     | Replace local data with a fresh production snapshot           |
| `pnpm db:setup`                       | Create, update, and seed the database if it's empty           |
| `pnpm db:reset`                       | Drop the database and set it up again from the seed           |
| `pnpm db:admin`                       | Create an admin to sign in with locally                       |
| `pnpm db:reset-admin-password`        | Set a new password for an admin, and sign them out everywhere |
| `pnpm db:e2e-admin`                   | Add the local admin the end-to-end tests sign in as           |
| `pnpm tools:script:dev tools/<file>`  | Run a tool with `graphql/.env`, such as `tools/youtube.ts`    |
| `pnpm test`                           | Run the tests                                                 |
| `pnpm typecheck`                      | Type-check with TypeScript                                    |

To run a tool against production, use `railway run` with the database's public URL; there is no production env file.

## Project Structure

```
src/
├── index.ts          # Entry point: starts observability, then server.ts
├── server.ts         # Node HTTP server, Apollo Server and request logging
├── app.ts            # Routes and middleware (Remix router)
├── context.ts        # What each resolver is given: the signed-in user
├── env.ts            # The environment variables, checked on start
├── logger.ts         # The server's logger
├── authentication.ts # Password sign-in, sessions and the token middleware
├── authorization.ts  # The admin checks, for routes and resolvers
├── passwords.ts      # Password hashing, for sign-in, the admin and the tools
├── passkeys.ts       # Passkey sign-in and registration
├── hardening.ts      # Query size limits and error masking
├── database/         # remix/data-table: the database, its tables, search and unique slugs
├── resolvers/        # GraphQL resolvers
├── schema/           # GraphQL type definitions
├── listings/         # Venue listings from Bowery Presents/AEG and Ticketmaster
├── uploads/          # Media upload handling
├── utils/            # A cache, and reading the post editor's text
└── jobs/             # Scheduled tasks (cron)
tools/
├── database/         # Seed dump, reset, production refresh, the tables.ts check, and admin passwords
├── apple-music.ts    # Looks up Apple Music's data for the artists that have none
├── older-uploads.ts  # Saves the pictures that older uploads don't have, once
├── websites/         # A browser snippet that reads setlists from setlist.fm
├── youtube.ts        # Runs the YouTube import
├── shows.ts          # Runs the cleanup of old shows
└── listings-urls.ts  # Venue listing page URLs
dump/
└── highforthis-seed.dump  # pg_dump used by db:reset
migrations/           # The SQL migrations that make the tables
remix.json            # Where `remix db` finds the database and the migrations
```
