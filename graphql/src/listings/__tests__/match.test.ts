import { describe, expect, it } from 'vitest';

import { matchListing } from '../match.ts';
import type { Listing } from '../types.ts';

function listing(overrides: Partial<Listing> = {}): Listing {
  return {
    source: 'aeg',
    sourceId: '1634214',
    localDate: '2026-11-30',
    localTime: '20:00',
    startsAt: new Date('2026-12-01T01:00:00Z'),
    timeZone: 'America/New_York',
    headliners: ['Dinosaur Jr'],
    support: ['Cowboy Hunters'],
    status: 'Buy Tickets',
    cancelled: false,
    url: null,
    ...overrides,
  };
}

function show(date: string, artists: string[], source?: { source: string; sourceId: string }) {
  return {
    localDate: date,
    source: source?.source ?? null,
    sourceId: source?.sourceId ?? null,
    artists: artists.map((name) => ({ artist: { name } })),
  };
}

describe('matchListing', () => {
  it('matches the show added from the listing', () => {
    const added = show('2026-11-30', ['Someone Else'], {
      source: 'aeg',
      sourceId: '1634214',
    });

    expect(matchListing(listing(), [added])).toEqual({ show: added, dateChanged: false });
  });

  it('flags a listing that moved to another day after it was added', () => {
    const added = show('2026-11-28', ['Dinosaur Jr'], {
      source: 'aeg',
      sourceId: '1634214',
    });

    expect(matchListing(listing(), [added])).toEqual({ show: added, dateChanged: true });
  });

  it('matches a hand-entered show on the same day by artist name', () => {
    const entered = show('2026-11-30', ['Dinosaur Jr.']);

    expect(matchListing(listing(), [entered]).show).toBe(entered);
  });

  it('compares advertised calendar days across New Year', () => {
    const sphere = (localDate: string) =>
      listing({ localDate, timeZone: 'America/Los_Angeles', headliners: ['Phish'], support: [] });
    // Phish at Sphere at 8 PM on New Year's Eve, and at 12:30 AM on New Year's Day
    const newYearsEve = show('2026-12-31', ['Phish']);
    const afterMidnight = show('2027-01-01', ['Phish']);

    expect(matchListing(sphere('2026-12-31'), [newYearsEve]).show).toBe(newYearsEve);
    expect(matchListing(sphere('2027-01-01'), [afterMidnight]).show).toBe(afterMidnight);
  });

  it("doesn't flag a show added from a listing at a venue outside New York", () => {
    const added = show('2027-04-08', ['Phish'], { source: 'aeg', sourceId: 'sphere' });
    const sphere = listing({
      sourceId: 'sphere',
      localDate: '2027-04-08',
      timeZone: 'America/Los_Angeles',
    });

    expect(matchListing(sphere, [added])).toEqual({ show: added, dateChanged: false });
  });

  it('ignores shows on other days, with other artists, or from other listings', () => {
    const shows = [
      show('2026-12-01', ['Dinosaur Jr']),
      show('2026-11-30', ['Beirut']),
      // the early show, added from its own listing, isn't the late show
      show('2026-11-30', ['Dinosaur Jr'], { source: 'aeg', sourceId: 'early' }),
    ];

    expect(matchListing(listing(), shows)).toEqual({ show: null, dateChanged: false });
  });

  it("doesn't match by artist before the date is announced", () => {
    const entered = show('2026-11-30', ['Dinosaur Jr']);

    expect(matchListing(listing({ localDate: null }), [entered]).show).toBeNull();
  });
});
