import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isWordPressProbe } from './probes.ts';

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
});
