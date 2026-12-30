# AGENTS.md

Guidance for coding agents working in `graphql/`. Read [`README.md`](README.md) for setup, migrations, scheduled jobs and the project's structure.

## Database writes

Two saves can run at once, and a deploy overlaps two servers. For every write you add, change or review, ask what happens if another request or server writes the same data between any two of its steps. These are the mistakes that reviews here keep finding:

- **Saving in pieces.** Writes that belong together go in one `db.transaction()`. Inside it, use `tx` for every query and pass it to helpers. A query on `db` runs on another connection, outside the transaction.
- **Checking, then writing.** A transaction alone doesn't make this safe: at Postgres's default isolation, two can both pass the check before either writes. Pick the first of these that fits:
  1. A unique index or foreign key, or an upsert on one.
  2. One `updateMany` whose `where` has every value the decision relied on, so it changes nothing if they've moved on (`updateVenue` in `src/resolvers/Venue.ts`).
  3. A lock on the row the decision relied on, taken before reading it: `for update`, or `for share` to only hold it steady (`deletePasskeyHandler` in `src/passkeys.ts`, `issueToken` in `src/authentication.ts`).
  4. `lock table … in share row exclusive mode` when there may be no row to lock, as when replacing a whole list. It holds up every other write to the table, so keep it to small ones (`updateMediaSettings` in `src/resolvers/Settings.ts`).
- **Trusting what was read before slow work.** Geocoding, drawing, uploads and other requests happen outside the transaction, which would otherwise hold a connection and its locks. Afterward, check that what the work was based on is unchanged, in the same transaction or statement as the write. That includes values from related rows, such as a neighborhood's name (`locate` in `src/resolvers/Establishment.ts`).
- **Queueing a record instead of its ID.** Read it when its turn comes, as it can have changed while it waited (`prepareVenueMaps` in `src/jobs/venue-maps.ts`).
- **Relying on memory to take turns.** A `Map`, a promise queue or a "last saved" variable only covers one server. Use the database to coordinate across servers.
- **Changing the bucket and a row separately.** Files don't roll back. Save files before the row that names them, and delete them only after checking that no row does. If cleanup can delete a file that a save is about to name, both need the same lock. That's the exception to keeping requests outside a transaction: do the slow work first, and hold the lock only for the bucket changes and the row (`src/jobs/shows-map.ts`).
- **Starting follow-up work too early.** Background work that reads the saved data, such as `refreshShowsMap()`, starts after the transaction commits.

A `serializable` transaction can fail because of another one, and has to be run again when it does (SQLSTATE `40001`). Prefer the options above.

The unit tests mock `db`, so they pass with or without a lock. Test the outcome when the data changes partway through, such as an `updateMany` that matches nothing. Check a new lock with two connections to a local Postgres.

In the pull request's description, say what else can write the same data and what keeps the two apart.

## Checks

From the monorepo root, run `pnpm test:graphql`, `pnpm lint`, `pnpm knip` and `pnpm --filter @highforthis/graphql typecheck`.
