import { TRANSLATED_LOCALES } from '#/lib/locales.ts';

const APPLE_APP_ID = 'LQR2VDPY65.com.scottctaylor.HighForThis';

/**
 * The pages the app has a screen for, as Apple's patterns: `*` is any run of characters and `?` any
 * one. A link to any other page stays in the browser, which can show it: one video's page, which
 * the app has only a list for, the admin, a feed, or an address the site doesn't have.
 */
const APP_PAGES = [
  '/shows',
  '/shows/*',
  '/artist/*',
  '/venue/*',
  '/posts',
  '/post/*',
  '/podcast',
  '/podcast/*',
  '/videos',
  // A year's videos
  '/videos/????',
];

/** Apple Universal Links association document (`/.well-known/apple-app-site-association`). */
export function appleAppSiteAssociation() {
  const paths = [
    '/',
    ...APP_PAGES,
    ...TRANSLATED_LOCALES.flatMap((locale) => [
      `/${locale}`,
      `/${locale}/`,
      ...APP_PAGES.map((page) => `/${locale}${page}`),
    ]),
  ];
  return {
    applinks: {
      details: [
        {
          appIDs: [APPLE_APP_ID],
          components: paths.map((path) => ({ '/': path })),
        },
      ],
    },
  };
}
