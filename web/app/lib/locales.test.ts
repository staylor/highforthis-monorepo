import { readFileSync } from 'node:fs';

import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { FORMATS, inLocale, LANGUAGE_NAMES, localeOf, LOCALES, withoutLocale } from './locales.ts';

describe('the languages', () => {
  it('are the ones the strings are written in: add a new one to LOCALES', () => {
    const catalog: { languages: string[] } = JSON.parse(
      readFileSync(new URL('../../../shared/strings/catalog.json', import.meta.url), 'utf8')
    );
    assert.deepEqual([...LOCALES], catalog.languages);
  });

  it('each have a name of their own, and formats that are theirs', () => {
    assert.equal(new Set(Object.values(LANGUAGE_NAMES)).size, LOCALES.length);
    for (const locale of LOCALES) {
      const formats = new Intl.Locale(FORMATS[locale]);
      assert.equal(formats.language, locale);
      assert.deepEqual(Intl.DateTimeFormat.supportedLocalesOf(FORMATS[locale]), [FORMATS[locale]]);
    }
  });
});

describe("a page's language", () => {
  it('is the one its path starts with, and English otherwise', () => {
    assert.equal(localeOf('/es'), 'es');
    assert.equal(localeOf('/es/shows/history'), 'es');
    assert.equal(localeOf('/fr/shows'), 'fr');
    assert.equal(localeOf('/'), 'en');
    assert.equal(localeOf('/shows'), 'en');
    // A path that only starts with a language's letters, and languages there are no pages in
    assert.equal(localeOf('/essay'), 'en');
    assert.equal(localeOf('/zz/shows'), 'en');
    // English has no prefix of its own: /en/shows is a page that isn't there
    assert.equal(localeOf('/en/shows'), 'en');
    assert.equal(withoutLocale('/en/shows'), '/en/shows');
  });

  it('comes off a path, which is the same page in English', () => {
    assert.equal(withoutLocale('/es'), '/');
    assert.equal(withoutLocale('/es/shows/s1'), '/shows/s1');
    assert.equal(withoutLocale('/shows/s1'), '/shows/s1');
    assert.equal(withoutLocale('/'), '/');
  });

  it('goes onto a path, for the same page in another language', () => {
    assert.equal(inLocale('/', 'es'), '/es');
    assert.equal(inLocale('/shows/s1', 'es'), '/es/shows/s1');
    assert.equal(inLocale('/es/shows/s1', 'es'), '/es/shows/s1');
    assert.equal(inLocale('/es/shows/s1', 'en'), '/shows/s1');
    assert.equal(inLocale('/es/shows/s1', 'fr'), '/fr/shows/s1');
    assert.equal(inLocale('/es', 'en'), '/');
    assert.equal(inLocale('/videos/2024', 'en'), '/videos/2024');
  });

  it("never makes a path that starts another site's address", () => {
    assert.equal(inLocale('/es//example.com/shows', 'en'), '/example.com/shows');
    assert.equal(inLocale('/es//example.com/shows', 'fr'), '/fr/example.com/shows');
    assert.equal(inLocale('//example.com', 'en'), '/example.com');
    assert.equal(inLocale('/fr///example.com', 'en'), '/example.com');
  });
});
