import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { inLocale, localeOf, withoutLocale } from './locales.ts';

describe("a page's language", () => {
  it('is the one its path starts with, and English otherwise', () => {
    assert.equal(localeOf('/es'), 'es');
    assert.equal(localeOf('/es/shows/history'), 'es');
    assert.equal(localeOf('/'), 'en');
    assert.equal(localeOf('/shows'), 'en');
    // A path that only starts with a language's letters, and languages there are no pages in
    assert.equal(localeOf('/essay'), 'en');
    assert.equal(localeOf('/fr/shows'), 'en');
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
    assert.equal(inLocale('/es', 'en'), '/');
    assert.equal(inLocale('/videos/2024', 'en'), '/videos/2024');
  });
});
