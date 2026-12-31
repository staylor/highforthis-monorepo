import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { acceptTestSession, get, post, stubGraphQL } from '#/actions/admin/controller.fixtures.ts';

const videos = {
  count: 1,
  edges: [
    {
      node: {
        id: 'v1',
        title: 'Wilco - Live at the Ryman',
        slug: 'wilco-live-at-the-ryman',
        year: 2024,
        publishedAt: Date.UTC(2024, 4, 10, 12),
      },
    },
  ],
  pageInfo: { hasNextPage: false },
  years: [2025, 2024, 2023],
};

const video = {
  id: 'v1',
  title: 'Wilco - Live at the Ryman',
  slug: 'wilco-live-at-the-ryman',
  dataType: 'youtube#video',
  dataPlaylistId: 'PL2024',
  year: 2024,
  thumbnails: [
    { width: 120, height: 90, url: 'https://i.ytimg.com/120.jpg' },
    { width: 480, height: 360, url: 'https://i.ytimg.com/480.jpg' },
  ],
};

describe('admin videos', () => {
  acceptTestSession();

  it('lists videos with the year filter, filtered by ?year and ?search', async (t) => {
    const operations = stubGraphQL(t, { VideosAdmin: { videos } });
    const html = await (await get('/admin/video?year=2024&search=wilco&page=1')).text();
    assert.match(html, /<a href="\/admin\/video\/v1">Wilco - Live at the Ryman<\/a>/);
    assert.match(html, /<a href="\/video\/wilco-live-at-the-ryman" data-rmx-document/);
    assert.match(html, /Published<br \/>5\/10\/2024/);
    // The filter keeps the search, and the search keeps the filter, but neither keeps the page
    assert.match(html, /<select name="year" aria-label="Select Year"/);
    assert.match(html, /<option value="2024" selected>2024<\/option>/);
    // The select is a client entry, which starts with a hydration marker
    assert.match(
      html,
      /<input type="hidden" name="search" value="wilco" \/>(<!--[^>]*-->)?<select name="year"/
    );
    assert.match(html, /<input type="hidden" name="year" value="2024" \/><input type="search"/);
    assert.doesNotMatch(html, /<input type="hidden" name="page"/);
    assert.deepEqual(operations.find((op) => op.operationName === 'VideosAdmin')?.variables, {
      first: 20,
      search: 'wilco',
      year: 2024,
    });
  });

  it('keeps the filter when it matches nothing, so it can be changed', async (t) => {
    stubGraphQL(t, {
      VideosAdmin: {
        videos: { count: 0, edges: [], pageInfo: { hasNextPage: false }, years: [2024] },
      },
    });
    const html = await (await get('/admin/video?year=2023')).text();
    assert.match(html, /<select name="year"/);
    assert.match(html, /No items found\./);
  });

  it('deletes the checked videos and says how many', async (t) => {
    const operations = stubGraphQL(t, { DeleteVideo: { removeVideo: true } });
    const response = await post('/admin/video?year=2024', 'intent=delete&ids=v1');
    assert.equal(
      response.headers.get('location'),
      'http://localhost/admin/video?year=2024&deleted=1'
    );
    assert.deepEqual(operations, [{ operationName: 'DeleteVideo', variables: { ids: ['v1'] } }]);
  });

  it('has a button that imports the videos, and keeps the filter', async (t) => {
    const operations = stubGraphQL(t, {
      VideosAdmin: { videos },
      ImportVideos: { importVideos: { added: 2, removed: 1, complete: true } },
    });
    const list = await (await get('/admin/video?year=2024')).text();
    assert.match(list, /<input type="hidden" name="intent" value="import" \/>/);
    assert.match(list, /<button type="submit"[^>]*>Import from YouTube<\/button>/);

    const response = await post('/admin/video?year=2024&deleted=1', 'intent=import');
    assert.equal(response.status, 303);
    const location = response.headers.get('location') ?? '';
    assert.equal(location, 'http://localhost/admin/video?year=2024&added=2&removed=1');
    assert.deepEqual(operations.at(-1), { operationName: 'ImportVideos', variables: {} });

    const html = await (await get(location)).text();
    assert.match(html, /Added 2 videos from YouTube\./);
    assert.match(html, /Removed 1 video that/);
  });

  for (const { name, answer, query, says } of [
    {
      name: 'nothing changed',
      answer: { importVideos: { added: 0, removed: 0, complete: true } },
      query: '?imported=0',
      says: /There were no videos to add or remove\./,
    },
    {
      name: "a playlist couldn't be read",
      answer: { importVideos: { added: 1, removed: 0, complete: false } },
      query: '?added=1&importFailed=1',
      says: /The import from YouTube didn/,
    },
    {
      name: 'GraphQL failed',
      answer: new Response(null, { status: 500 }),
      query: '?importFailed=1',
      says: /The import from YouTube didn/,
    },
  ]) {
    it(`says so after an import when ${name}`, async (t) => {
      stubGraphQL(t, { VideosAdmin: { videos }, ImportVideos: answer });
      const response = await post('/admin/video', 'intent=import');
      const location = response.headers.get('location') ?? '';
      assert.equal(location, `http://localhost/admin/video${query}`);
      assert.match(await (await get(location)).text(), says);
    });
  }

  it('shows a video with its thumbnail and playlist link', async (t) => {
    stubGraphQL(t, { VideoEdit: { video } });
    const html = await (await get('/admin/video/v1?message=updated')).text();
    assert.match(html, /<img src="https:\/\/i.ytimg.com\/480.jpg" alt="Wilco - Live at the Ryman"/);
    assert.match(html, /<input type="text" name="dataType" value="youtube#video"/);
    assert.match(
      html,
      /<a href="https:\/\/www.youtube.com\/playlist\?list=PL2024"[^>]*>View 2024 Playlist<\/a>/
    );
    assert.match(html, /Video updated\./);
    // No add page
    assert.doesNotMatch(html, /href="\/admin\/video\/add"/);
  });

  it('leaves the thumbnail out when a video has none', async (t) => {
    stubGraphQL(t, { VideoEdit: { video: { ...video, thumbnails: [] } } });
    const response = await get('/admin/video/v1');
    assert.equal(response.status, 200);
    assert.doesNotMatch(await response.text(), /i\.ytimg\.com/);
  });

  it('saves an edit, keeping a title like "1999" a string and leaving an empty type out', async (t) => {
    const operations = stubGraphQL(t, { UpdateVideo: { updateVideo: video } });
    const response = await post('/admin/video/v1', 'title=1999&slug=1999&dataType=youtube%23video');
    assert.equal(
      response.headers.get('location'),
      'http://localhost/admin/video/v1?message=updated'
    );
    assert.deepEqual(operations.at(-1), {
      operationName: 'UpdateVideo',
      variables: { id: 'v1', input: { title: '1999', slug: '1999', dataType: 'youtube#video' } },
    });

    const emptied = await post('/admin/video/v1', 'title=1999&slug=1999&dataType=');
    assert.equal(emptied.status, 303);
    assert.deepEqual(operations.at(-1), {
      operationName: 'UpdateVideo',
      variables: { id: 'v1', input: { title: '1999', slug: '1999' } },
    });
  });

  it("answers 404 for a video that doesn't exist", async (t) => {
    stubGraphQL(t, { VideoEdit: { video: null } });
    const response = await get('/admin/video/nothing');
    assert.equal(response.status, 404);
  });
});
