import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isWordPressProbe, rejectWordPress } from './probes.ts';

describe('isWordPressProbe', () => {
  it('matches WordPress and .env probe paths regardless of case', () => {
    for (const pathname of ['/wp-login.php', '/WP-ADMIN/', '/xmlrpc.php', '/.env', '/.ENV.local']) {
      assert.equal(isWordPressProbe(pathname), true, pathname);
    }
  });

  it('ignores normal site and API paths', () => {
    for (const pathname of ['/', '/shows', '/graphql', '/admin', '/post/wp-something']) {
      assert.equal(isWordPressProbe(pathname), false, pathname);
    }
  });

  it('turns probes away with 403 and lets normal requests pass', async () => {
    const middleware = rejectWordPress();
    const blocked = await middleware({ url: new URL('http://localhost/.env') }, () => {
      throw new Error('should not call next');
    });
    assert.equal(blocked.status, 403);

    const allowed = await middleware(
      { url: new URL('http://localhost/shows') },
      () => new Response('ok')
    );
    assert.equal(allowed.status, 200);
  });
});
