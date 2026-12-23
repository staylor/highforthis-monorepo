import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { getAdminT, getT } from './i18n.ts';

describe('site translations', () => {
  it('resolves catalog strings, app twins, and untranslated titles', () => {
    assert.equal(getT('en')('nav.home'), 'Home');
    assert.equal(getT('es')('nav.shows'), 'Conciertos');
    assert.equal(getT('fr')('title'), 'High for This');
  });

  it('pluralizes and formats integer counts in each language’s locale', () => {
    assert.equal(getT('en')('videos.count', { count: 1 }), '1 video');
    assert.equal(getT('en')('videos.count', { count: 1234 }), '1,234 videos');
    assert.equal(getT('es')('videos.count', { count: 1_000_000 }), '1,000,000 de videos');
    assert.equal(getT('pt')('videos.count', { count: 1234 }), '1.234 vídeos');
    assert.equal(getT('pt')('videos.count', { count: 1_000_000 }), '1.000.000 de vídeos');
    assert.equal(getT('fr')('entity.stats.rank', { rank: 1234 }), 'Numéro 1\u202f234');
    // Years stay ungrouped while counts format as numbers
    assert.equal(
      getT('en')('shows.historyDescription', { count: 1234, year: 2005 }),
      "Every show we've been to, newest first: 1,234 shows since 2005."
    );
  });

  it('sets French non-breaking spaces before high punctuation and inside guillemets', () => {
    assert.equal(getT('fr')('notFound.message'), 'Aïe\u00a0! Introuvable\u00a0!');
  });
});

describe('admin translations', () => {
  const t = getAdminT();

  it('resolves nested keys, _zero/_one/_other plurals, and number formatting', () => {
    assert.equal(t('settings.site.language.en-US'), 'English (United States)');
    assert.equal(t('shows.listings.add', { count: 0 }), 'Add Shows');
    assert.equal(t('shows.listings.add', { count: 1 }), 'Add 1 Show');
    assert.equal(t('shows.listings.add', { count: 3 }), 'Add 3 Shows');
    assert.equal(t('dashboard.errorsOf', { errors: 12, requests: 3456 }), '12 of 3,456 responses');
    assert.equal(t('tags.remove', { tag: '{{tag}}' }), 'Remove {{tag}}');
  });
});
