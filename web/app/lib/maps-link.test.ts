import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { isAndroid, mapsLink } from './maps-link.ts';

const venue = {
  name: 'Bowery Ballroom',
  address: '6 Delancey St\r\n\n New York, NY 10002 ',
  latitude: 40.72,
  longitude: -73.99,
};

describe('mapsLink', () => {
  it('is to Apple Maps, or to Google Maps on Android', () => {
    assert.equal(
      mapsLink(venue),
      'https://maps.apple.com/?q=Bowery+Ballroom&ll=40.72%2C-73.99&z=18'
    );
    const google = new URL(mapsLink(venue, true));
    assert.equal(google.origin + google.pathname, 'https://www.google.com/maps/search/');
    assert.equal(google.searchParams.get('api'), '1');
    assert.equal(
      google.searchParams.get('query'),
      'Bowery Ballroom, 6 Delancey St, New York, NY 10002'
    );
  });

  it('is to the point on Google Maps when the venue has no address', () => {
    for (const address of [undefined, null, ' \n ']) {
      const { searchParams } = new URL(mapsLink({ ...venue, address }, true));
      assert.equal(searchParams.get('query'), '40.72,-73.99');
    }
  });
});

describe('isAndroid', () => {
  const from = (agent?: string) =>
    isAndroid(
      new Request('https://highforthis.com', { headers: agent ? { 'user-agent': agent } : {} })
    );

  it('goes by what the browser says it is', () => {
    assert.equal(from('Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile'), true);
    assert.equal(from('Mozilla/5.0 (Android 15; Mobile; rv:145.0) Firefox/145.0'), true);
    assert.equal(
      from('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari/604.1'),
      false
    );
    assert.equal(from('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'), false);
    assert.equal(from(), false);
  });
});
