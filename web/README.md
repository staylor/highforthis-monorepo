# @highforthis/web

The public High For This site and its admin, built with [Remix 3](https://github.com/remix-run/remix). This server forwards the API (`/graphql`) and the start of a passkey sign-in (`/auth/passkeys/authenticate/options`) to GraphQL, so passkeys belong to the site's domain. It forwards media uploads (`/upload`) too, adding the admin's token from the session cookie, which the upload page can't read.

Remix 3 has no bundler. The server renders every page, the browser runtime turns same-origin links into client navigations, and the few interactive parts (dark mode, the mobile menu, the year select, video thumbnails and tiles) hydrate as client entries. The asset server compiles browser modules on request and serves them unbundled through an import map, fingerprinted in production.

A client navigation gets its page with `fetch`, and Remix turns away an answer of 500 and up, which leaves the page as it was and says nothing. So the browser entry gets pages with its own resolver (`app/actions/public/resolve-frame.ts`): a page the server sends with an `X-Show-Page` header is shown whatever its status. `renderAdminPage()` sends it with its failure pages, such as a form whose save GraphQL failed. A navigation that still fails loads in full instead (`app/actions/public/failed-navigation.ts`), so the browser shows the server's error page, or its own. The exception is a form's post that got no answer: posting again is for the person to decide, so the page stays as it was and the admin says the post may not have gone through (`app/ui/admin/public/unanswered.tsx`).

## Stack

- **[Remix 3](https://github.com/remix-run/remix)**: routing, server rendering, client entries and the asset server
- **CSS** from Remix's `css()` mixin in components, which renders each page's rules into its `<head>`, and a few plain stylesheets in `app/styles/public/` (see [Styles](#styles))
- **GraphQL** through a small `fetch` client (`app/lib/graphql.ts`), on the server only: each request gets its own, so there's no cache to keep. An operation that fails is logged and thrown, so a page whose query fails answers 500. Only the query every page shares (`loadRootData`) is optional, and pages render without it.
- **Translations** on the server (`app/lib/i18n.ts`), compiled directly from `shared/strings/catalog.json` with `Intl.PluralRules` and `Intl.NumberFormat` and compile-time checked keys; client entries get translated strings as props. A page is in the language of its address (see [Languages](#languages))
- **OpenObserve browser RUM**, which records readers' page views for the admin dashboard, and not crawlers'

## Development

`pnpm dev` from the monorepo root starts GraphQL and web. The site is at http://localhost:3000, and the admin at http://localhost:3000/admin.

```bash
pnpm web:dev   # just this app
```

`pnpm dev` restarts the server on changes. `pnpm hmr` (in this folder) also hot-reloads server and browser modules.

### Environment Variables

| Variable | Description |
| --- | --- |
| `SERVER_PORT` | Web server port (default: `3000`; Railway's `PORT` wins) |
| `GQL_HOST` | GraphQL server URL (default: `http://localhost:8081`) |
| `UPLOADS_URL` | Public base for relative media paths, e.g. `/media` or `https://cdn.example.com/uploads`. Defaults to the Google Storage URL for web’s `GCS_BUCKET` (default `wonderboymusic`). Share the bucket setting with GraphQL when using GCS. |
| `TOKEN_KEY` | Admin session cookie name (default: `__session`) |
| `TOKEN_SECRET` | Admin session cookie secret; required in production and on Railway (development and tests have a default) |
| `PASSWORD_LOGIN_ENABLED` | Set to `false` to sign in with passkeys only; must match `graphql` |
| `SIGN_IN_RATE_LIMITS` | Set to `off` to stop limiting sign-ins per address, as the end-to-end tests do |
| `ANDROID_SHA256_CERT_FINGERPRINTS` | Comma- or whitespace-separated SHA-256 signing certificate fingerprints published at `/.well-known/assetlinks.json` for Android App Links (`com.highforthis`) |
| `OPENOBSERVE_URL`, `OPENOBSERVE_USER`, `OPENOBSERVE_PASSWORD` | OpenObserve's address and credentials, for the admin dashboard's page views |
| `OPENOBSERVE_ORG` | OpenObserve organization the dashboard searches (default: `default`) |
| `OPENOBSERVE_RUM_APPLICATION_ID` | OpenObserve RUM application ID; setting any required RUM variable enables browser monitoring |
| `OPENOBSERVE_RUM_CLIENT_TOKEN` | Browser ingestion token from OpenObserve's RUM setup (this token is intentionally sent to browsers) |
| `OPENOBSERVE_RUM_SITE` | OpenObserve host or URL, such as `https://openobserve.example.com` |
| `OPENOBSERVE_RUM_ORGANIZATION_IDENTIFIER` | OpenObserve organization (default: `default`) |
| `OPENOBSERVE_RUM_SESSION_SAMPLE_RATE` | Percentage of sessions monitored (default: `100`) |
| `OPENOBSERVE_RUM_TRACE_SAMPLE_RATE` | Percentage of same-origin requests correlated with backend traces (default: `100`) |
| `OPENOBSERVE_RUM_SERVICE` | RUM service name (default: `web`) |
| `OPENOBSERVE_RUM_ENVIRONMENT` | Deployment environment (defaults to the Railway environment or `NODE_ENV`) |
| `OPENOBSERVE_RUM_VERSION` | Deployed version (defaults to the Railway Git SHA) |

Signing in keeps the admin's GraphQL token in a cookie signed with `remix/cookie` (`app/lib/admin/session.ts`), for 12 hours. Public pages only read it to know someone is signed in: an admin's pages aren't cached, so they show edits right away.

### Admin pages

Signing in is at `/login`, and the admin's pages are under `/admin`.

- Admin controllers are made with `adminController()`, and single admin routes with `adminAction()` (`app/middleware/admin.ts`), so each has `sameOrigin()` and then `requireAdmin()`: they reject cross-site form posts and require an admin session GraphQL accepts, which then sits on `context.admin` with a GraphQL client that sends the token.
- `renderAdminPage()` (`app/actions/admin/render-page.tsx`) renders a page in the admin's document and layout, from `app/ui/admin/`. Its content is keyed by the page's path, so client navigation to another page, a venue's listings after another's say, starts it over, and only the same page, such as a form whose save failed, keeps what was typed, ticked and picked.
- A section's list, add and edit pages render with `renderListPage()`, `renderAddPage()` and `renderEditPage()` from the same module, which give each the section's heading and links from its strings (`<section>.heading`, `.all`, `.add`, `.edit`, `.update`): an add or edit page links to the section's list, an edit page to its add page too, and an edit page's button says "Update". Pages that are neither, such as the shows' bulk add and the album covers, use `renderAdminPage()`.
- Each section's controllers share their actions from the same module: `listAction()` handles a list's deletes and its rows' boxes, and `formActions()` an add or edit page and its form's post. Lists show their rows with `ListTable`, `TitleCell` and `toggleColumn()` (`app/ui/admin/list-table.tsx`), and forms pick uploads with `mediaField()` (`app/actions/admin/media/field.tsx`).
- Forms save through `submitForm()` (`app/lib/admin/forms.ts`). Each form's data module lists its text fields, which stay strings and are sent as null when emptied. A save that fails renders the form's page again with what was submitted: as a 422 that says why when GraphQL turned the input down, and as a 502 when GraphQL itself failed. The form stays the same element on the page, so its client entries, such as the post editor, keep what was typed.
- Admin pages use `admin.css` (see [Styles](#styles)) and their own strings, `app/lib/admin/strings.en.json`, loaded the first time an admin page asks for them.
- Their client entries, such as the featured media picker and the list's inline toggle, live in `app/ui/admin/public/`. The admin's menu and its client entries build their links from `routes` (`app/routes.ts`). Links out of the admin, such as a list's "View" links to the public site, set `data-rmx-document={documentLoad(href)}` (`app/ui/admin/links.ts`), so they load in full instead of through client navigation.

### Search and sharing

`renderPage()` (`app/actions/render-page.tsx`) gives every page that's there the tags a search result and a shared link are made from, and `Document` writes them: a description, the page's own address (`<link rel="canonical">`, the site's URL and the page's path without its query string), Open Graph's and X's tags, and a picture, which is the site's own unless the page has one. The site's is `public/share.png`: its icon beside its name at 1200 by 630, both within the middle 630 so that a square crop keeps them. `siteImage()` (`app/lib/shared-images.ts`) says its size, so a file of another size needs that changed with it. The shows, places, posts and podcast pages have a card with their name and what's there instead, one in each language. The cards are files too, in `public/og/`: after a change to their words or their design (`app/lib/share-cards.ts`), run `pnpm share-cards` and commit what it draws. A test fails until then. A page that isn't there, or that failed, has none of them. An action says what it knows of its page in `renderPage()`'s options:

- `description`: a sentence or two, which is cut at about 160 characters. Its strings are in the catalog, with the page's others.
- `image`: the page's picture, from `app/lib/shared-images.ts`: an upload in a size fit to share, an artist's artwork or a video's thumbnail.
- `data`: what the page is about in schema.org's terms, built by `app/lib/structured-data.ts` and carried as one JSON-LD script. A show is a `MusicEvent`, a post a `BlogPosting`, a video a `VideoObject`.
- `noindex` keeps a page out of search results, as a list's later pages and a year with nothing in it are.

`/robots.txt` keeps crawlers out of the admin and the API and names `/sitemap.xml`, which lists every page there is to find, in each language (`app/actions/sitemap.ts`): a new kind of page needs adding there. A path with a slash at its end redirects to the path without it, and `/shows/list`, an old address of the list, to `/shows`.

### Pictures

The `/img/` routes in `app/actions/image.ts` send pictures from the site's own address, which saves the browser a connection. An upload's crops are sent as they're stored (`/img/u/<path>`). The CMS makes them in WebP. Beside a crop from before that, in JPEG, PNG or GIF, there's a WebP of the same name, which `uploadImageUrl()` asks for. Smaller pictures use the 220- and 440-pixel tiles the CMS makes of each upload (`uploadPictureUrl()`). `graphql/tools/older-uploads.ts` made the older uploads' files once.

A video's posters are stored too, in the video's own shape (`videoPicture()`, and [how they're made](../graphql/README.md#video-posters)). Until a new video has them, its picture comes from YouTube.

Apple Music's artwork is Apple's own WebP, sent as it came at the sizes pages ask for (`/img/am/<host>/<path>`, from `artworkUrl()`). It goes through this origin because an artist's page that gets it from Apple scores 99 on a phone in Lighthouse, where every page has to score 100.

The Apple Watch app can't decode WebP or AVIF, so it asks for a crop at `/img/jpeg/440/<path>` and gets the JPEG that the CMS saved beside it.

The server makes no pictures of its own: sharp is only here for `pnpm share-cards` and the tests. These URLs are immutable. The server loads four at a time. A picture is a redirect to where it's stored when it's over 10 MiB, when 110 are already waiting, or when it has waited five seconds for its turn.

For post images, the preload and the image use the same set of widths. A square thumbnail and a landscape crop of the same upload have different framing, so they never appear together in a resolution `srcset`.

### The shows coming up

`/shows` lists them, and `/shows/calendar` (`app/actions/shows/calendar.tsx`) has them a month at a time, from the month of the next show to the month of the last: `/shows/calendar/2030/06`. The first of those months is `/shows/calendar` alone, and an address for a month outside them goes there too. On a wide screen each show is on its day. On a narrow one a day leads to its shows in a list under the calendar, so both are in the page and each width hides one. The week starts on the day it does in the page's language.

`/shows/map` (`app/actions/shows/map.tsx`) has their venues on a map, each a pin with its number of shows, and lists the same venues under it by area (`shared/src/areas.ts`). The pins are drawn on a canvas, which a keyboard or a screen reader can't get at, and the list is also what's there when the map can't load. [MapLibre](https://maplibre.org) draws it and each venue page's interactive map (`app/ui/public/venue-map.tsx`) in the browser, from its prebuilt files at `/vendor/maplibre-gl@<version>/` (`app/lib/maplibre-bundle.ts`), which only pages with a map load. The map itself comes from [OpenFreeMap](https://openfreemap.org), which needs no key. The reader's browser asks `tiles.openfreemap.org` for it.

The shows map starts with an AVIF preview of the first area, which [GraphQL draws](../graphql/README.md#the-shows-and-places-maps) (`shared/src/shows-map-drawing.ts`). It has to look like MapLibre's map, which takes its place, so the two share their pins, their clusters and the sizes of the map's frame (`shared/src/shows-map.ts`), and MapLibre opens at the center and zoom the preview was drawn from. There's a frame, and a preview at twice its size, for each of four widths of the page. A preview is never scaled to fit: a narrower page cuts off its sides, where there are no pins. Choosing an area opens the interactive map there. If the preview fails, the browser tries MapLibre automatically.

GraphQL saves each drawing's eight previews into an immutable folder (`maps/shows/<drawing>/<frame>/<theme>.avif`) and records the drawing in `MapPreview`. When the saved drawing matches the live venues, the page serves them through `/img/u/...` with immutable caching. While a new drawing is still being rendered after an edit (or locally when the database differs), the page omits the preview so MapLibre draws the current pins immediately.

### The places

`/places` (`app/actions/places/page.tsx`) has the restaurants and bars from the admin on the same map, with the cuisines and neighborhoods to browse by under it, each with how many places it has. `/places?view=all` lists every place by neighborhood, and a pin's card has what the list says of its place. Each place and cuisine has an emoji, which GraphQL picks for the site and the apps (`graphql/src/resolvers/utils/cuisine-emoji.ts`). A cuisine that isn't listed there has a plate. `/places?place=slice` has one place alone, which is what a search's result opens. `/places/eats` has the restaurants and `/places/drinks` the bars. A cuisine and a neighborhood in the address filter any of them (`/places?cuisine=thai&neighborhood=nolita`) and list what's left, and each menu offers only what the other leaves. The menus work without a script, with a button. Each page starts with [a picture of its own map](../graphql/README.md#the-shows-and-places-maps) through `/img/u/maps/places/<map>/<drawing>/<frame>/<theme>.avif` once GraphQL has saved a preview matching the live places. Until that drawing is ready after an edit — and for any filtered view — MapLibre draws the current pins at once, and a map that's already there goes to them.

The header has the pages in two menus, Music and Places (`app/ui/nav-menu.tsx`), which are native popovers. The phone's menu lists each section's pages under its name.

### The venues' maps

Each venue page starts with a 600×600 WebP preview drawn at twice its display size. [GraphQL prepares both themes](../graphql/README.md#venue-map-previews) in the uploads bucket. The dark mode switch leaves a `darkMode` cookie alongside its choice in `localStorage` so the server can send the right image first. The browser loads MapLibre, which is about 1 MB with the map's tiles, when the reader rests a mouse on the preview, clicks or taps it, puts a second finger on it or focuses it with the keyboard. If the style or its vector source fails, the preview stays in place and a click tries again.

Until a new venue has its pair, its page has the link to the maps app alone.

The apps open links to `/shows/…`, and take what follows for a show's ID. A page under it that they have no screen for goes in `SITE_PAGES` (`app/actions/well-known.ts`), which keeps its links in the browser on Apple's devices.

### The site's own search

`/search` (`app/actions/search/page.tsx`) is a form that sends what's typed back to the page (`?q=wilco`), so a search is an address that can be shared, and it works with no script. GraphQL finds and ranks the results ([its README](../graphql/README.md#search)). The page has a few of each kind, with a tab for each that says how many there are, and `type` and `after` in the address page through one kind. The page isn't in the sitemap and has `noindex`: what it finds is listed already, and there's no end of searches.

### Languages

The public pages are in English at the site's root and in each other language under its code: `/es/shows` in Spanish, `/fr/shows` in French, `/pt/shows` in Portuguese. The admin, the podcast feed and what we write, such as a post, are in English alone. [`TRANSLATIONS.md`](../TRANSLATIONS.md) has how to add a string, the words to use and how to add a language.

- `LOCALES` and `FORMATS` in `app/lib/locales.ts` come from the catalog. Browser modules import only the locale types. `app/routes.ts` defines the pages once and mounts them at the root and under each other language's code, and `app/router.ts` maps every language's mount to the same actions. The `translations()` middleware reads the language from the request's path and gives each request its `locale`, its `t` and its `pages`, the routes in that language.
- Link to a page through `pages` (`context.pages`, or `getApp(handle).pages` in a component), so a link from a Spanish page stays in Spanish. A component that renders outside a page, as a frame's rows do, takes the `locale` as a prop and uses `pagesIn(locale)`.
- Write dates, times and numbers with the helpers in `app/ui/shows/utils.ts`, or `Intl` with `FORMATS[locale]` (`app/lib/locales.ts`).
- Every page names its address in each language (`<link rel="alternate" hreflang>`), and the sitemap lists each page in all of them. The header's globe (`app/ui/language-menu.tsx`) opens a list of the languages, each a link to the page in it, and the phone's menu (`app/ui/mobile-menu.tsx`) lists them with its other links; both are native popovers, with no script.

### Styles

Components style themselves with `css()` from `remix/component`, in their `mix` prop. During server rendering Remix collects the rules into `<style>` tags in the page's `<head>`, in the `rmx` cascade layer, so a page is styled before any JavaScript loads. Shared pieces are in `app/ui/public/styles.ts`: breakpoints, font sizes, `merge()` for combining style objects, and the site's card, button, label and link styles. The admin's are in `app/ui/admin/public/styles.ts`.

Every public page opens with `PageHeader` (`app/ui/page-header.tsx`), which holds the page's one `<h1>`: in the logo's type on the pages a section opens with (`display`), and in the body's on a page about one thing, such as an artist or a post. A section within a page starts with `SectionHeader`, and the shows' pages share `ShowsNav` (`app/ui/shows/nav.tsx`).

The plain stylesheets in `app/styles/public/`, served by the asset server, put their rules in the `base` layer, which `rmx` wins over:

- `base.css`, on every page: the design tokens (colors, fonts and shadows, as custom properties), a reset, and form controls' defaults
- `site.css`: the public site's page and link styles. Dark mode, the `dark` class on `<html>`, switches the site's color scheme, so colors there and in components pick a side with `light-dark()`.
- `admin.css`: the classes the post editor's Lexical theme gives the DOM it draws, which `css()` can't reach

### Fonts

The site serves Inter and Bungee Shade itself, from `app/styles/public/fonts/`. They're Google Fonts' `latin` and `latin-ext` files without what no page uses: Inter's weights under 400 and its alternate letters and figures, and Bungee Shade's measurements for vertical text. A weight under 400, or a font feature that isn't named here, needs the files made again. With `pip install fonttools==4.69.1 brotli==1.2.1 uharfbuzz==0.57.0`, this makes the same bytes:

```bash
cd app/styles/public/fonts
inter=https://fonts.gstatic.com/s/inter/v21 bungee=https://fonts.gstatic.com/s/bungeeshade/v17
curl $inter/UcCo3FwrK3iLTcviYwYZ8UA3.woff2 -o inter-latin.woff2
curl $inter/UcCo3FwrK3iLTcvsYwYZ8UA3J58.woff2 -o inter-latin-ext.woff2
curl $inter/UcCm3FwrK3iLTcvnUwQT9mI1F54.woff2 -o inter-italic-latin.woff2
curl $inter/UcCm3FwrK3iLTcvnUwoT9mI1F55MKw.woff2 -o inter-italic-latin-ext.woff2
curl $bungee/DtVkJxarWL0t2KdzK3oI_jkc6SjTjQJElg.woff2 -o bungee-shade-latin.woff2
curl $bungee/DtVkJxarWL0t2KdzK3oI_jkc5yjTjQJElti5.woff2 -o bungee-shade-latin-ext.woff2
for file in inter-*.woff2; do
  fonttools varLib.instancer --no-recalc-timestamp $file wght=400:900 -o $file
done
for file in *.woff2; do
  pyftsubset $file --unicodes='*' --notdef-outline --drop-tables+=vhea,vmtx \
    --layout-features=kern,mark,mkmk,ccmp,locl,calt,tnum --flavor=woff2 --output-file=$file
done
```

RUM tracks views manually: Remix navigates with the browser's Navigation API, which the RUM SDK doesn't watch, so `app/actions/public/rum.ts` starts a view on load and after each navigation.

The browser loads the OpenObserve SDK as its prebuilt bundle, served from `/vendor/openobserve-rum@<version>/` by `app/lib/openobserve-bundle.ts`. Served through the asset server, it would be about 200 separate modules, each with an import map entry on every page.

## Production

```bash
pnpm build   # builds shared; there is no app build step
pnpm start   # NODE_ENV=production; compiles, minifies and fingerprints modules on request
```

Assets are served from `/assets` by this server with immutable caching. On Railway, the CDN on the site's domain keeps them at the edge. The prebuilt files under `/vendor` are too, and the server compresses them once, with Brotli's best quality, as it starts (`compressVendorFiles()`).

Every page is sent with a Content Security Policy (`pagePolicy()` in `app/middleware/headers.ts`) that lets scripts run only from this site, or inline with the response's nonce. Remix gives the nonce to the import map and to the styles `css()` renders, and `Document` gives it to its own inline scripts from `context.nonce`. A new inline script needs the nonce too, and a script from another host needs adding to the policy.

On Railway (detected by `RAILWAY_ENVIRONMENT_NAME`), the server trusts the `X-Forwarded-*` headers from Railway's edge, which replaces any the client sends, so requests get their public `https://` URL, which keeps redirects on https and lets form posts pass `sameOrigin()`.

A merge that changes web and GraphQL deploys both at once, and web can be ready first. So before Railway starts a new web deployment, its pre-deploy command (`pnpm await-api`, in [`railway.toml`](railway.toml)) asks GraphQL for the fields this build needs that the GraphQL release before it doesn't have, every one skipped, so nothing runs. It waits up to four minutes for GraphQL to know them. If GraphQL still doesn't, the deploy fails and the web that's live stays: deploy web again once GraphQL is live. When a change has web ask GraphQL for something new, name it in `newFields` in [`app/lib/api-ready.ts`](app/lib/api-ready.ts).

## Scripts

| Script           | Description                                   |
| ---------------- | --------------------------------------------- |
| `pnpm dev`       | Start in development                          |
| `pnpm hmr`       | Start in development with hot module reload   |
| `pnpm build`     | Build shared                                  |
| `pnpm start`     | Start the production server                   |
| `pnpm await-api` | Wait for the GraphQL this build needs         |
| `pnpm test`      | Run tests with Remix's test runner            |
| `pnpm typecheck` | Type-check                                    |

The admin's controller tests share a stand-in for GraphQL and requests from a signed-in admin, from `app/actions/admin/controller.fixtures.ts`.

## Project Structure

```
app/
├── routes.ts          # Every route's URL pattern
├── router.ts          # Middleware and controllers
├── actions/           # Controllers and pages, by route
│   └── public/        # Browser entry, RUM and other client modules
├── ui/                # Components (ui/public/ holds client entries)
├── lib/               # GraphQL client, i18n and its strings, RUM config, admin session and forms
├── middleware/        # Proxies, GraphQL client, translations, admin session checks
├── styles/public/     # Global stylesheets: tokens, reset, and the site's and admin's base styles
└── types/             # Generated GraphQL schema and operation types
server.ts              # Node HTTP server and logging
hmr.ts                 # `pnpm hmr`: the server with hot module reload
await-api.ts           # `pnpm await-api`: Railway's pre-deploy wait for GraphQL
tools/oxlint/          # Our own lint rules, and the types they ask about
railway.toml           # Railway's build, pre-deploy and start commands
public/                # Static files
```

Use the Remix skill in [`.agents/skills/remix/SKILL.md`](.agents/skills/remix/SKILL.md) when building features; it explains how to find the framework's guides and API docs in `node_modules/remix`.
