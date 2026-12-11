import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import {
  acceptTestSession,
  get,
  invalid,
  post,
  stubGraphQL,
} from '#/actions/admin/test-support.ts';

const venues = {
  edges: [
    { node: { id: 'v1', name: 'Brooklyn Steel', listingsUrl: 'https://www.boweryboston.com/x' } },
    { node: { id: 'v2', name: 'Elsewhere', listingsUrl: null } },
  ],
};

const listing = (fields: Record<string, unknown>) => ({
  cancelled: false,
  dateChanged: false,
  headliners: [],
  localDate: '2026-08-15',
  localTime: '20:00:00',
  newArtists: [],
  show: null,
  sourceId: 'l1',
  status: 'On Sale',
  support: [],
  url: 'https://tickets.example/l1',
  ...fields,
});

const venueListings = {
  error: null,
  source: 'aeg',
  listings: [
    listing({
      sourceId: 'l1',
      headliners: ['Wilco'],
      support: ['Spoon'],
      newArtists: ['Spoon'],
    }),
    listing({
      sourceId: 'l2',
      headliners: ['Big Thief'],
      show: { id: 's7' },
      dateChanged: true,
    }),
    listing({ sourceId: 'l3', headliners: ['Lorde'], cancelled: true }),
  ],
};

describe('admin venue listings', () => {
  acceptTestSession();

  it('lists the venues with a listings page to choose from', async (t) => {
    const operations = stubGraphQL(t, { VenueListingsAdmin: { venues } });
    const html = await (await get('/admin/show/listings')).text();
    assert.match(html, /<h1[^>]*>Venue Listings<\/h1>/);
    assert.match(html, /<option value="\/admin\/show\/listings\/v1">Brooklyn Steel<\/option>/);
    assert.doesNotMatch(html, /Elsewhere/);
    assert.doesNotMatch(html, /<table/);
    assert.deepEqual(
      operations.find((op) => op.operationName === 'VenueListingsAdmin')?.variables,
      {
        venueId: '',
        withListings: false,
      }
    );
  });

  it('says so when no venue has a listings page', async (t) => {
    stubGraphQL(t, { VenueListingsAdmin: { venues: { edges: [] } } });
    const html = await (await get('/admin/show/listings')).text();
    assert.match(html, /No venues have a listings page yet\./);
  });

  it("shows a venue's listings, which ones can be added, and with whom", async (t) => {
    const operations = stubGraphQL(t, { VenueListingsAdmin: { venues, venueListings } });
    const html = await (await get('/admin/show/listings/v1?added=2&artistsCreated=1')).text();
    assert.match(html, /<option value="\/admin\/show\/listings\/v1" selected>Brooklyn Steel/);
    assert.match(html, /Bowery Presents \(AEG\) · 3 upcoming/);
    assert.match(html, /Added 2 shows\. Created 1 new artists\./);
    // The one that can be added has its box and artists, the new artist marked
    assert.match(
      html,
      /<input type="checkbox" name="selected" value="l1" aria-label="Select Sat, 8\/15\/26"/
    );
    assert.match(html, /<input type="text" name="artists-l1" value="Wilco"/);
    assert.match(html, /8:00 PM/);
    assert.match(html, /title="Already one of your artists"[^>]*>Wilco<\/span>/);
    assert.match(html, />\+ Spoon<\/button>/);
    // One that's already in the data links to it, and one that's cancelled says so
    assert.match(html, /value="l2" disabled/);
    assert.match(html, /<a href="\/admin\/show\/s7"[^>]*>✓ Added<\/a>/);
    assert.match(html, /The date changed after it was added/);
    assert.match(html, /value="l3" disabled/);
    assert.match(html, /<td[^>]*>Cancelled<\/td>/);
    assert.match(html, /<button type="submit" disabled[^>]*>Add Shows<\/button>/);
    assert.deepEqual(
      operations.find((op) => op.operationName === 'VenueListingsAdmin')?.variables,
      {
        venueId: 'v1',
        withListings: true,
      }
    );
  });

  it("is a page of its own for each venue, so one venue's picks don't carry to the next", async (t) => {
    stubGraphQL(t, { VenueListingsAdmin: { venues, venueListings } });
    const main = (html: string) => html.match(/<main\b[^>]*>/)?.[0] ?? '';
    assert.match(
      main(await (await get('/admin/show/listings')).text()),
      / data-rmx-key="\/admin\/show\/listings"/
    );
    assert.match(
      main(await (await get('/admin/show/listings/v1')).text()),
      / data-rmx-key="\/admin\/show\/listings\/v1"/
    );
  });

  it("says why a venue's listings couldn't be loaded", async (t) => {
    stubGraphQL(t, {
      VenueListingsAdmin: {
        venues,
        venueListings: {
          error: "nope isn't a URL.",
          source: null,
          listings: [],
        },
      },
    });
    const html = await (await get('/admin/show/listings/v1')).text();
    assert.match(html, /<div role="alert"[^>]*>nope isn't a URL\.<\/div>/);
  });

  it('adds the picked listings with their artists and says how many', async (t) => {
    const operations = stubGraphQL(t, {
      ImportListings: { importListings: { artistsCreated: 1, showsCreated: 2 } },
    });
    const response = await post(
      '/admin/show/listings/v1',
      'selected=l1&artists-l1=Wilco%3B+Spoon&selected=l4&artists-l4=Lorde&artists-l5=Ignored'
    );
    assert.equal(response.status, 303);
    assert.equal(
      response.headers.get('location'),
      '/admin/show/listings/v1?added=2&artistsCreated=1'
    );
    assert.deepEqual(operations, [
      {
        operationName: 'ImportListings',
        variables: {
          venueId: 'v1',
          input: [
            { sourceId: 'l1', artists: ['Wilco', 'Spoon'] },
            { sourceId: 'l4', artists: ['Lorde'] },
          ],
        },
      },
    ]);
  });

  it('shows the available slugs for an ambiguous artist', async (t) => {
    stubGraphQL(t, {
      ImportListings: invalid('Use slug:low or slug:low-2.'),
      VenueListingsAdmin: { venues, venueListings },
    });
    const response = await post('/admin/show/listings/v1?added=2', 'selected=l1&artists-l1=Low');
    assert.equal(response.status, 422);
    const html = await response.text();
    assert.match(html, /role="alert"[^>]*>Use slug:low or slug:low-2\./);
    assert.doesNotMatch(html, /Added 2 shows\./);
    // The alert lives in a wrapper that is already there before a failure, so client navigation
    // keeps the listings form and its picks
    assert.match(html, /<div><div role="alert"[^>]*>Use slug:low or slug:low-2\.<\/div><\/div>/);
  });

  it("says so when the listings couldn't be added", async (t) => {
    stubGraphQL(t, { VenueListingsAdmin: { venues, venueListings } });
    const response = await post('/admin/show/listings/v1', 'selected=l1&artists-l1=Wilco');
    assert.equal(response.status, 502);
    // For Remix's navigation, which turns a 502 away unless the page says it's the one to show
    assert.ok(response.headers.has('X-Show-Page'));
    assert.match(await response.text(), /The shows could not be added\. Please try again\./);
  });
});
