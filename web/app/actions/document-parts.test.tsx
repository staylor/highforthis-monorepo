import * as assert from 'remix/assert';
import { renderToString } from 'remix/component/server';
import { describe, it } from 'remix/test';

import { HeadHints } from './document-parts.tsx';

describe('HeadHints', () => {
  it("preloads each picture and connects early only to another site's origin", async () => {
    const html = await renderToString(
      <HeadHints
        preload={{ src: '/img/u/640/2024/05/stage.webp' }}
        preloads={[
          { src: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg' },
          { src: 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg' },
        ]}
      />
    );
    // The site's own pictures come over the connection the page came over
    assert.deepEqual(
      [...html.matchAll(/<link rel="preconnect" href="([^"]+)"/g)].map(([, href]) => href),
      ['https://i.ytimg.com']
    );
    assert.equal(html.match(/rel="preload" as="image"/g)?.length, 3);
    assert.match(html, /href="\/img\/u\/640\/2024\/05\/stage\.webp"/);
  });

  it('has nothing to say for a page without a picture to preload', async () => {
    assert.equal(await renderToString(<HeadHints preloads={[]} />), '');
  });
});
