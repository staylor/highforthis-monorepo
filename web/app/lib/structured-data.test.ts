import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { routes } from '#/routes.ts';

import { musicEvent, musicVenue, podcastEpisode, startDate } from './structured-data.ts';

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
