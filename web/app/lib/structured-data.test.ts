import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { routes } from '#/routes.ts';

import {
  blogPosting,
  breadcrumbs,
  musicEvent,
  musicGroup,
  musicVenue,
  organization,
  podcastEpisode,
  podcastSeries,
  startDate,
  videoObject,
  website,
} from './structured-data.ts';

const site = 'https://highforthis.com';

describe('startDate', () => {
  it('is the date alone until a time is announced', () => {
    assert.equal(startDate({ localDate: '2026-12-02', localTime: null }), '2026-12-02');
  });

  it("is the venue's clock when that's all that's known", () => {
    const listed = { localDate: '2026-12-02', localTime: '20:00', startsAt: null };
    assert.equal(startDate(listed), '2026-12-02T20:00');
  });

  it("says how far the venue's clock is from UTC when the exact start is known", () => {
    const starts = (localDate: string, localTime: string, startsAt: number) =>
      startDate({ localDate, localTime, startsAt });
    // New York in winter and in summer, India's half hour, and UTC itself
    assert.equal(starts('2026-12-02', '20:00', Date.UTC(2026, 11, 3, 1)), '2026-12-02T20:00-05:00');
    assert.equal(starts('2030-06-14', '20:00', Date.UTC(2030, 5, 15, 0)), '2030-06-14T20:00-04:00');
    assert.equal(
      starts('2030-06-14', '20:00', Date.UTC(2030, 5, 14, 14, 30)),
      '2030-06-14T20:00+05:30'
    );
    assert.equal(
      starts('2030-06-14', '20:00', Date.UTC(2030, 5, 14, 20)),
      '2030-06-14T20:00+00:00'
    );
    // A time with seconds keeps them
    assert.equal(
      starts('2030-06-14', '20:00:30', Date.UTC(2030, 5, 15, 0, 0, 30)),
      '2030-06-14T20:00:30-04:00'
    );
  });

  it("keeps to the venue's clock when the exact start can't be that day's", () => {
    const off = { localDate: '2030-06-14', localTime: '20:00', startsAt: Date.UTC(2030, 5, 20) };
    assert.equal(startDate(off), '2030-06-14T20:00');
  });
});

describe('what structured data leaves out', () => {
  const venue = { name: 'Bowery Ballroom', slug: 'bowery-ballroom' };

  it('says only what is known of a venue', () => {
    const unknown = { ...venue, streetAddress: null, city: '', coordinates: null, website: null };
    assert.deepEqual(musicVenue(site, routes, unknown), {
      '@type': 'MusicVenue',
      name: 'Bowery Ballroom',
      url: 'https://highforthis.com/venue/bowery-ballroom',
    });
    // A place needs both of its coordinates
    const half = { ...venue, coordinates: { latitude: 40.72, longitude: null } };
    assert.equal(musicVenue(site, routes, half).geo, undefined);
  });

  it('says how many a venue holds only where that is a number', () => {
    const holds = (capacity: string | null) =>
      musicVenue(site, routes, { ...venue, capacity }).maximumAttendeeCapacity;
    assert.equal(holds('575'), 575);
    assert.equal(holds('19,500'), 19500);
    assert.equal(holds('1,5'), undefined);
    assert.equal(holds('575 standing'), undefined);
    assert.equal(holds(''), undefined);
    assert.equal(holds(null), undefined);
  });

  it('leaves out a show without tickets or artists, and an episode without audio', () => {
    const show = { id: 's1', url: null, schedule: { localDate: '2030-06-14' }, artists: [], venue };
    const event = musicEvent(site, routes, show, { name: 'Bowery Ballroom' });
    assert.deepEqual(Object.keys(event).sort(), [
      '@type',
      'eventAttendanceMode',
      'eventStatus',
      'location',
      'name',
      'startDate',
      'url',
    ]);
    assert.equal(event.eventStatus, 'https://schema.org/EventScheduled');

    const episode = { id: 'e1', title: 'Episode One', date: null };
    assert.deepEqual(podcastEpisode(site, routes, episode, {}), {
      '@type': 'PodcastEpisode',
      name: 'Episode One',
      url: 'https://highforthis.com/podcast/e1',
    });
    // A page in Spanish is about the thing's page in Spanish
    assert.equal(
      podcastEpisode(site, routes.es, episode, {}).url,
      'https://highforthis.com/es/podcast/e1'
    );
  });
});

describe('Google Rich Results required and recommended fields', () => {
  const venue = {
    name: 'Bowery Ballroom',
    slug: 'bowery-ballroom',
    streetAddress: '6 Delancey St',
    city: 'New York',
    state: 'NY',
    postalCode: '10002',
  };
  const artist = {
    name: 'Wilco',
    slug: 'wilco',
    website: 'https://wilcoworld.net',
    appleMusic: { url: 'https://music.apple.com/wilco' },
  };

  it('includes required fields on Organization, WebSite, and BreadcrumbList', () => {
    const org = organization(site, 'High for This');
    assert.equal(org['@type'], 'Organization');
    assert.equal(org['@id'], 'https://highforthis.com/#organization');
    assert.equal(org.name, 'High for This');
    assert.equal(org.url, 'https://highforthis.com/');
    assert.equal(org.logo, 'https://highforthis.com/favicon.png');

    const siteNode = website(site, {
      name: 'High for This',
      description: 'Music as it happens.',
      language: 'en-US',
    });
    assert.equal(siteNode['@type'], 'WebSite');
    assert.equal(siteNode.name, 'High for This');
    assert.equal(siteNode.url, 'https://highforthis.com/');
    assert.deepEqual(siteNode.publisher, { '@id': org['@id'] });

    const trail = breadcrumbs(site, [
      { name: 'Shows', path: '/shows' },
      { name: 'Wilco', path: '/artist/wilco' },
    ]);
    assert.deepEqual(trail, {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Shows', item: 'https://highforthis.com/shows' },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Wilco',
          item: 'https://highforthis.com/artist/wilco',
        },
      ],
    });
  });

  it('includes required fields on MusicEvent, BlogPosting, VideoObject, and PodcastSeries', () => {
    const event = musicEvent(
      site,
      routes,
      {
        id: 's1',
        url: 'https://tickets.example/s1',
        schedule: { localDate: '2030-06-14', localTime: '20:00' },
        artists: [artist],
        venue,
      },
      { name: 'Wilco', description: 'Wilco live', image: 'https://art.example/wilco.jpg' }
    );
    for (const required of [
      'name',
      'startDate',
      'location',
      'eventStatus',
      'eventAttendanceMode',
    ]) {
      assert.ok(event[required], `MusicEvent.${required}`);
    }

    const published = Date.UTC(2025, 0, 10, 12);
    const modified = Date.UTC(2025, 0, 15, 18, 30);
    const posting = blogPosting(
      site,
      routes,
      { slug: 'best-of-2024', title: 'Best of 2024', date: published, updatedAt: modified },
      { description: 'The year in records', image: 'https://highforthis.com/cover.webp' }
    );
    assert.equal(posting.headline, 'Best of 2024');
    assert.equal(posting.datePublished, '2025-01-10T12:00:00.000Z');
    assert.equal(posting.dateModified, '2025-01-15T18:30:00.000Z');
    assert.deepEqual(posting.author, { '@id': 'https://highforthis.com/#organization' });
    assert.deepEqual(posting.publisher, { '@id': 'https://highforthis.com/#organization' });

    const group = musicGroup(site, routes, artist, 'https://art.example/wilco.jpg');
    assert.equal(group['@type'], 'MusicGroup');
    assert.equal(group.url, 'https://highforthis.com/artist/wilco');

    const video = videoObject(
      site,
      routes,
      {
        dataId: 'abc123',
        slug: 'wilco-live',
        title: 'Wilco Live',
        publishedISO: '2025-01-01T00:00:00Z',
        thumbnails: [{ url: 'https://i.ytimg.com/vi/abc123/maxresdefault.jpg', width: 1280 }],
      },
      'Watch Wilco Live'
    );
    for (const required of ['name', 'thumbnailUrl', 'uploadDate', 'embedUrl']) {
      assert.ok(video[required], `VideoObject.${required}`);
    }

    const series = podcastSeries(
      site,
      routes,
      {
        title: 'High for This',
        description: 'Talking about shows',
        feedLink: 'https://highforthis.com/podcast.xml',
      },
      'https://highforthis.com/podcast.jpg'
    );
    assert.equal(series['@type'], 'PodcastSeries');
    assert.equal(series.webFeed, 'https://highforthis.com/podcast.xml');
  });
});
