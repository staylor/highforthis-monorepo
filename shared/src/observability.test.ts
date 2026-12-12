import assert from 'node:assert/strict';
import { test } from 'node:test';

import { outboundUrlAttributes } from './observability.ts';

test('a keyed outbound URL cannot restore signatures or user information to traces', () => {
  const origin = 'https://user:pass@example.test';
  assert.deepEqual(
    outboundUrlAttributes({ origin, path: '/events?%61piKey=abc&X-Goog-Signature=xyz' }),
    {
      'url.full': 'https://example.test/events',
      'url.query': 'REDACTED',
    }
  );
  assert.deepEqual(outboundUrlAttributes({ origin, path: '/events?X-Goog-Signature=xyz' }), {});
});
