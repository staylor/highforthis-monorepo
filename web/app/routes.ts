import { form, get, post, route } from 'remix/routes';

import type { Locale, TranslatedLocale } from './lib/locales.ts';

// The pages a reader sees, which every language has: English at the site's root, and each of the
// others under its code.
const pages = {
  home: get('/'),
  manifest: get('/manifest.webmanifest'),
  posts: get('/posts'),
  post: get('/post/:slug'),
  // Two artists have a dot in their slugs, where a `:slug` would end: st.-vincent
  artist: get('/artist/*slug'),
  venue: get('/venue/:slug'),
  podcast: route('/podcast', {
    index: get('/'),
    show: get('/:id'),
  }),
  shows: route('/shows', {
    index: get('/'),
    // The shows coming up, a month at a time: /shows/calendar/2030/06
    calendar: get('/calendar(/:year/:month)'),
    // Where they are
    map: get('/map'),
    history: get('/history(/:year)'),
    // The history's next page, which a lazy frame at the end of each page loads as it nears the
    // screen, appending another table of shows
    historyPage: get('/history(/:year)/page'),
    list: get('/list'),
    stats: get('/stats/:entity'),
    show: get('/:id'),
  }),
  // The restaurants and bars we like, on a map: all of them, and each kind
  places: route('/places', {
    index: get('/'),
    eats: get('/eats'),
    drinks: get('/drinks'),
  }),
  videos: get('/videos(/:year)'),
  video: get('/video/:slug'),
  // What's typed is in the query string, with a kind of result to see more of: ?q=wilco&type=shows
  search: get('/search'),
};

/**
 * Every route's URL pattern, shared by the server and browser for type-safe hrefs.
 * Optional segments are groups (`(/:year)`) and the catch-all is a named wildcard.
 */
export const routes = route({
  assets: get('/assets/*path'),
  health: get('/health'),
  ...pages,
  // The same pages under each other language's code: /es/shows. The browser loads this file, so
  // it imports nothing to make them from: a language in LOCALES is added here by hand, and
  // `pagesIn` doesn't compile until it is.
  es: route('/es', pages),
  fr: route('/fr', pages),
  pt: route('/pt', pages),
  podcastFeed: get('/podcast.xml'),
  showsMap: get('/maps/shows/:frame/:theme.avif'),
  placesMap: get('/maps/places/:map/:frame/:theme.avif'),
  image: get('/img/*path'),
  // For search engines and AI agents: what not to crawl, every page there is, and a Markdown overview
  robots: get('/robots.txt'),
  sitemap: get('/sitemap.xml'),
  llms: get('/llms.txt'),
  appleAppSiteAssociation: get('/.well-known/apple-app-site-association'),
  assetLinks: get('/.well-known/assetlinks.json'),
  // Signing in to the admin, with an optional error to show: unauthorized, failed or throttled
  login: form('/login(/:error)'),
  // Each form route is a GET page and its POST.
  admin: route('/admin', {
    dashboard: get('/'),
    logout: post('/logout'),
    passkeys: route('/passkeys', {
      list: form('/'),
      // JSON for the browser's WebAuthn calls, forwarded to GraphQL with the admin's token
      options: post('/options'),
      verify: post('/verify'),
    }),
    users: route('/user', {
      list: form('/'),
      add: form('/add'),
      edit: form('/:id'),
    }),
    artists: route('/artist', {
      list: form('/'),
      add: form('/add'),
      edit: form('/:id'),
    }),
    podcasts: route('/podcast', {
      list: form('/'),
      add: form('/add'),
      edit: form('/:id'),
    }),
    shows: route('/show', {
      list: form('/'),
      add: form('/add'),
      bulk: form('/bulk'),
      // A venue's upcoming shows from its listings page, to add to the shows
      listings: form('/listings(/:venueId)'),
      edit: form('/:id'),
    }),
    posts: route('/post', {
      list: form('/'),
      add: form('/add'),
      edit: form('/:id'),
    }),
    // Each settings page edits one settings document. General settings are also at /settings.
    settings: route('/settings', {
      site: form('(/site)'),
      media: form('/media'),
      podcast: form('/podcast'),
    }),
    // Videos come from YouTube, so there's no add page
    videos: route('/video', {
      list: form('/'),
      edit: form('/:id'),
    }),
    venues: route('/venue', {
      list: form('/'),
      add: form('/add'),
      edit: form('/:id'),
    }),
    establishments: route('/establishment', {
      list: form('/'),
      add: form('/add'),
      // What an establishment's form has to pick from
      cuisines: route('/cuisine', {
        list: form('/'),
        add: form('/add'),
        edit: form('/:id'),
      }),
      neighborhoods: route('/neighborhood', {
        list: form('/'),
        add: form('/add'),
        edit: form('/:id'),
      }),
      edit: form('/:id'),
    }),
    media: route('/media', {
      list: form('/'),
      upload: get('/upload'),
      albumCovers: form('/album-covers'),
      edit: form('/:id'),
    }),
    // The pages of uploads the featured media field's picker scrolls through, as JSON
    mediaPicker: get('/media-picker/:type'),
  }),
  notFound: '*path',
});

/** The pages in one language, for links that stay in it. */
export type Pages = (typeof routes)[TranslatedLocale] | Pick<typeof routes, keyof typeof pages>;

/** A language's pages: Spanish's shows are at `pagesIn('es').shows.index.href()`, /es/shows. */
export const pagesIn = (locale: Locale): Pages => (locale === 'en' ? routes : routes[locale]);
