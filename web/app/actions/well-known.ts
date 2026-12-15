const APPLE_APP_ID = 'LQR2VDPY65.com.scottctaylor.HighForThis';

// Admin, auth, API, upload, static asset, and feed endpoints stay in the browser rather than
// opening the native iOS/iPadOS app.
const EXCLUDED_COMPONENTS = [
  { '/': '/admin', exclude: true },
  { '/': '/admin/*', exclude: true },
  { '/': '/login', exclude: true },
  { '/': '/login/*', exclude: true },
  { '/': '/graphql', exclude: true },
  { '/': '/graphql/*', exclude: true },
  { '/': '/auth/*', exclude: true },
  { '/': '/upload', exclude: true },
  { '/': '/upload/*', exclude: true },
  { '/': '/assets/*', exclude: true },
  { '/': '/vendor/*', exclude: true },
  { '/': '/og/*', exclude: true },
  { '/': '/.well-known/*', exclude: true },
  { '/': '/podcast.xml', exclude: true },
  { '/': '/robots.txt', exclude: true },
  { '/': '/sitemap.xml', exclude: true },
  { '/': '/llms.txt', exclude: true },
  { '/': '/manifest.webmanifest', exclude: true },
  { '/': '/*/manifest.webmanifest', exclude: true },
];

/** Apple Universal Links association document (`/.well-known/apple-app-site-association`). */
export function appleAppSiteAssociation() {
  return {
    applinks: {
      details: [
        {
          appIDs: [APPLE_APP_ID],
          components: [...EXCLUDED_COMPONENTS, { '/': '/*' }],
        },
      ],
    },
  };
}
