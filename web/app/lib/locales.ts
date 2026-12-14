/**
 * The languages the site's pages are in. English is at the site's root, and each of the others
 * under its code: /es/shows. What we write, such as a post or an episode's notes, is in English
 * in all of them.
 */
export const LOCALES = ['en', 'es', 'fr'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE = 'en' satisfies Locale;
/** A language that has its pages under its code */
export type TranslatedLocale = Exclude<Locale, typeof DEFAULT_LOCALE>;
export const TRANSLATED_LOCALES = LOCALES.filter(
  (locale): locale is TranslatedLocale => locale !== DEFAULT_LOCALE
);

/** What each language calls itself, which is what a link to it says in any language. */
export const LANGUAGE_NAMES: Record<Locale, string> = {
  en: 'English',
  es: 'Español',
  fr: 'Français',
};

/**
 * Whose conventions each language's dates, times and numbers follow. The shows are in the United
 * States, where Spanish keeps the 12-hour clock that a show's time is given in. French has no
 * such habit anywhere, and reads a time on the 24-hour one: 20:00.
 */
export const FORMATS: Record<Locale, string> = { en: 'en-US', es: 'es-US', fr: 'fr-FR' };

const isLocale = (code: string | undefined): code is Locale =>
  LOCALES.some((locale) => locale === code);

/** The language of the page at a path: /es/shows is in Spanish, and /shows in English. */
export function localeOf(pathname: string): Locale {
  const [, first] = pathname.split('/');
  return isLocale(first) && first !== DEFAULT_LOCALE ? first : DEFAULT_LOCALE;
}

/** A page's path without its language: /es/shows is /shows, and /es is the home page's. */
export function withoutLocale(pathname: string) {
  const locale = localeOf(pathname);
  return locale === DEFAULT_LOCALE ? pathname : pathname.slice(locale.length + 1) || '/';
}

/** The same page in another language: /shows in Spanish is /es/shows. */
export function inLocale(pathname: string, locale: Locale) {
  // With one slash at its start. Two would start another site's address, and a link to English
  // from /es//example.com would otherwise go there.
  const path = withoutLocale(pathname).replace(/^\/{2,}/, '/');
  if (locale === DEFAULT_LOCALE) {
    return path;
  }
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}
