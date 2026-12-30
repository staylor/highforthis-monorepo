# High For This Monorepo

A full-stack monorepo for [highforthis.com](https://highforthis.com) — a music-focused site covering shows, artists, venues, videos, podcasts, and editorial content.

## Workspaces

| Workspace                          | Description                                                      |
| ---------------------------------- | ---------------------------------------------------------------- |
| [`graphql`](./graphql)             | GraphQL API server (Apollo Server, remix/data-table, PostgreSQL) |
| [`web`](./web)                     | Public site and admin (Remix 3)                                  |
| [`shared`](./shared)               | Logging, OpenTelemetry, and shared mobile GraphQL operations     |
| [`e2e`](./e2e)                     | Playwright end-to-end tests of the admin                         |
| [`observability`](./observability) | OpenObserve backend and GUI deployment                           |
| [`apple`](./apple)                 | iOS, iPadOS, macOS, tvOS and watchOS app (SwiftUI, Apollo iOS)   |
| [`android`](./android)             | Android, Android Auto, Android TV and Wear OS apps (Compose)     |

## Requirements

- macOS with [Homebrew](https://brew.sh)
- Node.js 24 (`nvm use` reads `.nvmrc`)
- pnpm 10 (`corepack enable` provides the version in `package.json`)

## Setup

```bash
pnpm bootstrap   # install Postgres and packages, create graphql/.env, load the seed data
pnpm dev         # GraphQL at http://localhost:8081/graphql, the site at http://localhost:3000, admin at /admin
```

Bootstrap reuses Homebrew’s running PostgreSQL 18 cluster. If its configured port (usually `5432`) is occupied at startup, bootstrap picks the first available port from `5433` and updates the local `DATABASE_URL` in `graphql/.env`. Remote database URLs keep their settings.

`pnpm bootstrap` is safe to run again: it only does what's missing and never replaces data. `pnpm db:reset` rebuilds the database from the seed, and `pnpm db:refresh` loads a production snapshot. The app runs without any API keys; add the ones a feature needs to `graphql/.env` (see [`graphql/README.md`](./graphql/README.md#environment-variables)).

Both Node services emit structured JSON logs. When an `OTEL_EXPORTER_OTLP_ENDPOINT` is configured, they also export correlated logs, traces, HTTP/GraphQL spans, and runtime metrics through OTLP. See [`observability/README.md`](./observability/README.md) for OpenObserve and Railway setup.

## Shared agent skills

Coding agents share [`.agents/skills/`](./.agents/skills/) at the repository root. Claude Code uses links in `.claude/skills/`, and Android Studio can reach the same directory through `android/.android-studio/skills` when you open `android/` as the project. The [Apple](./apple/AGENTS.md#apple-skills) and [Android](./android/AGENTS.md#android-skills) guides list when to use each skill.

- **Apple** — Run `pnpm skills:refresh apple` in each new checkout and after upgrading Xcode. This uses [Xcode 27's skill export](https://developer.apple.com/documentation/xcode/extending-and-customizing-agents) on your Mac. The exported skills and their Claude links stay out of Git.
- **Android** — The checkout includes eight skills from [Google's Android skills repository](https://github.com/android/skills), with the [source revision](./.agents/android-skills/revision) and [Apache 2.0 license](./.agents/android-skills/LICENSE.txt). Run `pnpm skills:refresh android` to update them from upstream and review the diff before committing.

Run `pnpm skills:refresh` to update both. The command replaces the selected skill directories, including bundled scripts and references. Keep project-specific instructions in `AGENTS.md`. If a running agent doesn't see new skills, reload its skills or start a new session.

## Scripts

| Script                          | Description                                                |
| ------------------------------- | ---------------------------------------------------------- |
| `pnpm bootstrap`                | Set up a fresh clone (Postgres, packages, .env, database)  |
| `pnpm skills:refresh`           | Refresh Apple and Android agent skills                    |
| `pnpm dev`                      | Start GraphQL and the web app in development               |
| `pnpm graphql:dev`              | Start GraphQL server in development (watch mode)           |
| `pnpm web:dev`                  | Start web app in development                               |
| `pnpm observability:dev`        | Start OpenObserve with Docker                              |
| `pnpm observability:dev:podman` | Start OpenObserve with Podman                              |
| `pnpm build`                    | Build `shared` and bundle `graphql` for production         |
| `pnpm codegen`                  | Run GraphQL Codegen (TypeScript types, schema, Apollo iOS) |
| `pnpm codegen:ios`              | Regenerate the app's Swift API from the committed schema   |
| `pnpm db:reset`                 | Rebuild the local database from the seed data              |
| `pnpm db:refresh`               | Replace the local database with the latest production data |
| `pnpm db:admin`                 | Create an admin to sign in with locally, or reset it       |
| `pnpm lint`                     | Lint with oxlint and ESLint (GraphQL), check formatting    |
| `pnpm lint-fix`                 | Lint, auto-fix and format                                  |
| `pnpm knip`                     | Find unused files, exports, and dependencies               |
| `pnpm test:graphql`             | Run GraphQL workspace tests                                |
| `pnpm test:web`                 | Run web workspace tests                                    |
| `pnpm test:browser`             | Run web's in-browser tests, such as the post editor's      |
| `pnpm test:e2e`                 | Run the end-to-end and WCAG accessibility tests (see below) |
| `pnpm test:lighthouse`          | Run Lighthouse 13 audits against public and seeded pages   |
| `pnpm e2e:admin`                | Create the local test admin, or reset its password         |
| `pnpm typecheck`                | Type-check all workspaces                                  |

`node --run lint` runs the same checks without starting pnpm. The lint processes start with more heap space and skip V8’s final optimization tier to spend less time collecting garbage and compiling code. Recheck the flags when upgrading Node. They keep what Node compiled in `node_modules/.cache/node-compile-cache`, so that the next run starts sooner.

For a cold lint benchmark, clear both `node_modules/.cache/eslint` and `node_modules/.cache/highforthis` before each `pnpm lint`. The lint patches in `patches/` let GraphQL Tools extract templates by walking Babel syntax nodes directly and GraphQL ESLint reuse fragment names while checking sibling documents. Recheck the patches when updating those packages.

oxlint hands a file to JavaScript only when a JS rule is on for it, so those rules are on for as few files as they can be. Lexical's rule runs in the post editor's folder alone, and importing Lexical anywhere else in web is a lint error. The unused fields rule is left out of a `pnpm lint` run that has none to report.

Lint also keeps two things in `node_modules/.cache/highforthis` that let it do less the next time. Both are hashes of all that a check reads, so neither can outlast a change to it, and both are safe to delete:

- **Files that a JS rule had nothing to say about** ([`remember.ts`](./web/tools/oxlint/remember.ts)). The translation and Lexical rules aren't run on such a file again until the file, the rule's options or what's installed changes. A file with a report is never kept, so reports, the comments that suppress them and fixes all still come from the rule.
- **Passes of the GraphQL check** ([`lint-graphql.js`](./scripts/lint-graphql.js)). ESLint isn't started when web's code, the shared documents, the schema, the two configs and what's installed are all as they were when it last passed. `pnpm lint-fix` always starts it.

## End-to-end tests

[`e2e`](./e2e) is a [Playwright](https://playwright.dev) suite that signs in to the admin and drives it, as production does. It finds things by URL, role, label and visible text. With Postgres running and `graphql/.env` in place (`pnpm bootstrap` does both):

```bash
pnpm test:e2e
```

By default each run creates a uniquely named database on the local PostgreSQL server configured by `DATABASE_URL`, applies the migrations, loads the committed seed, and drops that database on exit. The command builds `shared`, creates the test admin, installs Chromium if needed, and starts its own servers on ports 3200 (web) and 3202 (GraphQL). Both ports must be available.

- The test admin uses a generated password and a `.test` email address. Its credentials are stored in the ignored `e2e/.env`. Running `pnpm e2e:admin` separately prepares a persistent local database named `highforthis_e2e` by default.
- Set `E2E_DATABASE_URL` to use a prepared, seeded local test database. This opt-in database stays in place. Tests create and remove prefixed records and also modify settings and media captions. CI uses its disposable Postgres service this way.
- Playwright and Lighthouse restore the previous shows map preview during teardown if their test row is still current. The local Lighthouse audit draws the preview with OpenFreeMap tiles and serves it from a temporary directory. It checks that Chrome measures the preview as the largest contentful paint on `/shows/map`.
- To debug a test, `pnpm --filter @highforthis/e2e test:ui` runs the same database setup and opens Playwright’s UI. A failed test keeps a screenshot and a trace in `e2e/test-results/`.

- The "End-to-end tests" CI job runs when a pull request changes code or other inputs in `web`, `graphql`, `shared` or `e2e`, the Node or pnpm setup, or the CI workflow itself. Markdown-only changes skip the suite. The tests run against a Postgres 18 service loaded from the seed, with retries. When the suite fails, the job uploads the report, screenshots and traces as the `playwright-report` artifact. [CI workflow](./.github/workflows/ci.yml)

## GraphQL Codegen

The root `codegen.ts` builds the schema from the type definitions in [`graphql/src/schema`](./graphql/src/schema), the same ones the server uses, so it doesn't need the server running. It generates:

- `graphql/schema.graphql` — SDL schema file
- `graphql/types/graphql.ts` — TypeScript types for the server
- `web/app/types/schema.ts` and `web/app/types/graphql.ts` — TypeScript schema types, and the site's and admin's operations
- `apple/HighForThisAPI/` — Swift types for the app (via Apollo iOS, from `graphql/schema.graphql`)

```bash
pnpm codegen
```

CI fails when the schema or an operation changed without regenerating the TypeScript types. `pnpm codegen:ios` regenerates only `apple/HighForThisAPI/`, from the committed schema and `shared/graphql/`. Android (`android/core`) generates its Apollo Kotlin types at Gradle build time from `graphql/schema.graphql` and `shared/graphql/`. See [`apple/README.md`](./apple/README.md) and [`android/README.md`](./android/README.md).

### Unused fields

The lint rule `highforthis/unused-fields` reports each field that web's queries and fragments ask for and web's code never reads, in `pnpm lint` and in the editor. It follows data from a query to the components and helpers it's passed to, so a query can be in another file from the code that reads it. Take the field out and run `pnpm codegen`.

- It leaves out `id`, `__typename` and what mutations answer with, and doesn't count what only tests read.
- Data that goes where it can't be followed, as into `JSON.stringify()` or an `any`, all counts as read, so it can miss a field.
- Type a list's rows from the query (`UsersAdminQuery`), not the schema (`User`), or it can't tell that they're read.
- To keep a field it's wrong about, put a comment on the line above: `# keep-unused: why it stays`. It covers the fields inside that one too.
- The editor shows what was unused when the app was last saved. It looks at the whole app again in the background after each save, which takes about a second.
- `pnpm lint` keeps its last few answers in `node_modules/.cache/highforthis`. It only looks again at code it hasn't seen, which is after a change to web's code, shared's code, what's installed or the rule. Going back to a branch it has seen doesn't count.
- It reads shared's types from `shared/src`, so it doesn't need a build of shared.

The rule is in our own oxlint plugin ([`web/tools/oxlint`](./web/tools/oxlint)). oxlint gives a plugin one file at a time and no types, so [`types.ts`](./web/tools/oxlint/types.ts) gets the whole app's from TypeScript 7.1's API. Another rule that needs types can use it too.

## Dates and times

| Value | Representation and rule |
| --- | --- |
| A show’s advertised schedule | Store the venue’s Gregorian `localDate` and optional `localTime`. Use these fields for display, sorting and archive years. A date alone means the start time is unannounced. |
| A show’s actual start | Keep the IANA `timeZone` when supplied. Store `startsAt` as PostgreSQL `timestamptz(3)` and expose Unix milliseconds in GraphQL. A supplied instant must agree with the venue clock when its zone is known. A skipped or repeated clock time needs additional evidence to identify an instant. |
| Publication and system timestamps | Exchange an offset-bearing ISO timestamp or integer Unix milliseconds. Read and write the older PostgreSQL timestamp columns as UTC. Post and episode publication dates display on the New York editorial calendar. |
| Calendar windows and elapsed time | Compute the public upcoming cutoff, retention and daily reporting with calendar days in `America/New_York`. Use elapsed durations for timeouts, cache lifetimes and rolling performance metrics. |

Use the shared time functions at parsing and conversion boundaries. [Implementation](shared/src/time.ts) and [Temporal’s time zone guide](https://tc39.es/proposal-temporal/docs/timezone.html). The post editor rejects nonexistent New York times. For a newly entered repeated minute it uses the earlier occurrence. Editing an existing minute preserves the saved occurrence, seconds and milliseconds.

Show history groups by the venue’s calendar day. Statistics return the first and last venue days as ISO dates. Historical shows retain their advertised day and time, with an unknown zone and start where the source supplied neither.

## Observability

The shared [`@highforthis/shared`](./shared) workspace initializes OpenTelemetry before either application loads, allowing automatic HTTP, GraphQL, PostgreSQL, and runtime instrumentation plus structured Pino logging. Both apps are ES modules, which the HTTP instrumentation can't patch on import, so `startObservability()` requires `node:http` itself to trace incoming requests. Web names each request's span after the route that matched it, such as `GET /shows/:id` ([`web/app/lib/tracing.ts`](./web/app/lib/tracing.ts)), so its traces group by route and hold the GraphQL calls each page made. Requests receive an `x-request-id`; logs produced inside a trace also contain OpenTelemetry trace and span IDs.

OpenObserve runs as a separate Railway service using the pinned image and configuration in [`observability`](./observability). A persistent Railway volume mounted at `/data` is required.

## Passkey authentication

Admin users can register passkeys at `/admin/passkeys` and sign in with Face ID, Touch ID, a security key, or a nearby device. Registration is restricted to an existing authenticated admin session. The canonical production WebAuthn configuration is:

```text
WEBAUTHN_RP_ID=highforthis.com
WEBAUTHN_ORIGIN=https://highforthis.com
WEBAUTHN_RP_NAME=High For This Admin
PASSWORD_LOGIN_ENABLED=true
```

Set the WebAuthn variables on `graphql` and `PASSWORD_LOGIN_ENABLED` on `graphql` and `web`. Keep password login enabled until at least two passkeys have been registered and tested, then set `PASSWORD_LOGIN_ENABLED=false` on both. Locally, leave them unset: they default to `WEBAUTHN_RP_ID=localhost` and `WEBAUTHN_ORIGIN=http://localhost:3000`.

The GraphQL Railway pre-deploy command applies the database migrations (`pnpm db:migrate`) before the new application starts.

## Production

GraphQL and web each have `build` and `start` scripts. GraphQL's build bundles the server with esbuild and its start runs the bundle; web's build only builds `shared`, and its start runs the source through `remix/node-tsx`. In production, the environment variables are set on each Railway service; no `.env` file is read.

```bash
# Build all workspaces
pnpm build

# Start each workspace
pnpm --filter @highforthis/graphql start
pnpm --filter @highforthis/web start
```

## License

Private
