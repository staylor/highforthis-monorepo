import { readFileSync } from 'node:fs';

import { createInstance, type TFunction } from 'i18next';

import { DEFAULT_LOCALE, LOCALES, type Locale } from './locales.ts';

// i18next runs on the server, and translated strings reach hydrated components as props. The
// site's strings are beside this file, one file to a language, and the admin's in admin/. The
// admin is in English alone.
const siteStrings = (locale: Locale) =>
  JSON.parse(readFileSync(new URL(`./strings.${locale}.json`, import.meta.url), 'utf8'));

const i18n = createInstance();
await i18n.init({
  lng: DEFAULT_LOCALE,
  fallbackLng: DEFAULT_LOCALE,
  supportedLngs: [...LOCALES],
  defaultNS: 'global',
  ns: ['global'],
  resources: Object.fromEntries(LOCALES.map((locale) => [locale, { global: siteStrings(locale) }])),
  interpolation: { escapeValue: false },
});

export type { TFunction };

export function getT(locale: Locale = DEFAULT_LOCALE): TFunction {
  return i18n.getFixedT(locale);
}

/** Admin strings load on first use, so public pages never read them. */
export function getAdminT(locale = 'en'): TFunction {
  if (!i18n.hasResourceBundle('en', 'admin')) {
    const strings = JSON.parse(
      readFileSync(new URL('./admin/strings.en.json', import.meta.url), 'utf8')
    );
    i18n.addResourceBundle('en', 'admin', strings);
  }
  return i18n.getFixedT(locale, 'admin');
}
