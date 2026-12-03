// Saying a page's title after a navigation in place. It runs in a browser (`pnpm test:browser`),
// for the document it reads the title from and writes it into.
import * as assert from 'remix/assert';
import { describe, it, type TestContext } from 'remix/test';

import { ANNOUNCER_ID, announcePages } from './announce.ts';

/** The element the document renders for the title, and a stand-in for `window.navigation`. */
function page(t: TestContext) {
  const region = document.createElement('div');
  region.id = ANNOUNCER_ID;
  region.setAttribute('role', 'status');
  document.body.append(region);
  const title = document.title;
  t.after(() => {
    region.remove();
    document.title = title;
  });

  const navigation = new EventTarget();
  announcePages(navigation);
  return {
    region,
    /** A navigation that ends on a page with this title. */
    navigate(to: string, { hashChange = false } = {}) {
      navigation.dispatchEvent(Object.assign(new Event('navigate'), { hashChange }));
      document.title = to;
      navigation.dispatchEvent(new Event('navigatesuccess'));
    },
  };
}

describe('announcePages', () => {
  it('says nothing for the page the visit starts on', (t) => {
    const { region } = page(t);
    assert.equal(region.textContent, '');
  });

  it('says the title of the page a navigation ends on', (t) => {
    const { region, navigate } = page(t);
    navigate('Shows » High for This');
    assert.equal(region.textContent, 'Shows » High for This');
    navigate('Videos » High for This');
    assert.equal(region.textContent, 'Videos » High for This');
  });

  // A region's text has to change to be said, as a second page of videos has the first's title
  it('says a title again for the next page that has it', (t) => {
    const { region, navigate } = page(t);
    navigate('Videos » High for This');
    const first = region.textContent;
    navigate('Videos » High for This');
    assert.notEqual(region.textContent, first);
    assert.equal(region.textContent?.trim(), 'Videos » High for This');
    navigate('Videos » High for This');
    assert.equal(region.textContent, first);
  });

  it('says nothing for a link to somewhere on the same page', (t) => {
    const { region, navigate } = page(t);
    navigate('Shows » High for This');
    navigate('Shows » High for This', { hashChange: true });
    assert.equal(region.textContent, 'Shows » High for This');
  });

  it('does nothing without the Navigation API, where every page is loaded', () => {
    announcePages(undefined);
  });
});
