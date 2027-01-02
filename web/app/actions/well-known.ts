import { TRANSLATED_LOCALES } from '#/lib/locales.ts';

const APPLE_APP_ID = 'LQR2VDPY65.com.scottctaylor.HighForThis';
const ANDROID_PACKAGE_NAME = 'com.highforthis';
const HEX_64 = /^[0-9A-F]{64}$/;

/**
 * The pages the app has a screen for, as Apple's patterns: `*` is any run of characters and `?` any
 * one. A link to any other page stays in the browser, which can show it: one video's page, which
 * the app has only a list for, a search, the admin, a feed, or an address the site doesn't have.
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
  '/places',
  '/places/eats',
  '/places/drinks',
];

/**
 * The pages under an app page's pattern that it has no screen for. It would take what follows
 * /shows/ for a show's ID, so their links stay in the browser.
 */
const SITE_PAGES = [
  { '/': '/shows/calendar' },
  { '/': '/shows/calendar/*' },
  { '/': '/shows/map' },
  // One place, which the app opens from its own lists and search alone
  { '/': '/places', '?': { place: '?*' } },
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
          // The first pattern a link matches decides
          components: [
            ...['', ...TRANSLATED_LOCALES.map((locale) => `/${locale}`)].flatMap((language) =>
              SITE_PAGES.map((page) => ({ ...page, '/': `${language}${page['/']}`, exclude: true }))
            ),
            ...paths.map((path) => ({ '/': path })),
          ],
        },
      ],
    },
  };
}

function normalizeSha256Fingerprint(token: string): string | null {
  const hex = token.replaceAll(':', '').toUpperCase();
  if (!HEX_64.test(hex)) {
    return null;
  }
  return hex.match(/.{2}/g)!.join(':');
}

/**
 * Android Digital Asset Links statement list (`/.well-known/assetlinks.json`), read from
 * comma- or whitespace-separated SHA-256 certificate fingerprints in
 * `ANDROID_SHA256_CERT_FINGERPRINTS`.
 */
export function androidAssetLinks(env: NodeJS.ProcessEnv = process.env) {
  const raw = env.ANDROID_SHA256_CERT_FINGERPRINTS?.trim();
  if (!raw) {
    return [];
  }
  const fingerprints = [
    ...new Set(
      raw
        .split(/[\s,]+/)
        .map((token) => normalizeSha256Fingerprint(token))
        .filter((fingerprint): fingerprint is string => fingerprint !== null)
    ),
  ];
  if (fingerprints.length === 0) {
    return [];
  }
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: ANDROID_PACKAGE_NAME,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}
