import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import {
  formatClock,
  formatDay,
  formatMonth,
  formatNumericDay,
  formatSchedule,
  formatShowDay,
  formatShowLink,
  initials,
} from './utils.ts';

describe('initials', () => {
  it('stands in for artwork with the words that matter', () => {
    assert.equal(initials('Madison Square Garden'), 'MSG');
    assert.equal(initials('The Capitol Theatre'), 'CT');
    assert.equal(initials('Terminal 5'), 'T5');
    assert.equal(initials('Radio City Music Hall'), 'RCM');
    assert.equal(initials('The The'), 'TT');
    assert.equal(initials('Sphere'), 'S');
    assert.equal(initials(''), '');
  });
});

describe("a show's date and time", () => {
  const schedule = { localDate: '2030-06-14', localTime: '20:00' };

  it('reads as English does, which is what the admin and a call without a language get', () => {
    assert.deepEqual(formatSchedule(schedule), {
      month: 6,
      day: 14,
      year: 2030,
      monthName: 'June',
      weekday: 'Fri',
      formatted: '06/14',
      time: '8:00 PM',
    });
    assert.equal(formatDay(schedule, 'en'), 'June 14, 2030');
    assert.equal(formatShowDay(schedule, 'en'), 'Fri, June 14, 2030');
    assert.equal(formatNumericDay(schedule, 'en'), '06/14/2030');
    assert.equal(formatMonth(schedule, 'en'), 'June 2030');
    assert.equal(formatClock('00:05'), '12:05 AM');
  });

  it('reads as Spanish does: the day first, and a capital only where a label starts', () => {
    assert.deepEqual(formatSchedule(schedule, 'es'), {
      month: 6,
      day: 14,
      year: 2030,
      monthName: 'Junio',
      weekday: 'Vie',
      formatted: '14/06',
      // The 12-hour clock a show's time is given in, with plain spaces
      time: '8:00 p.m.',
    });
    // In a sentence
    assert.equal(formatDay(schedule, 'es'), '14 de junio de 2030');
    // On their own
    assert.equal(formatShowDay(schedule, 'es'), 'Vie, 14 de junio de 2030');
    assert.equal(formatMonth(schedule, 'es'), 'Junio de 2030');
    assert.equal(formatNumericDay(schedule, 'es'), '14/06/2030');
    assert.equal(formatClock('00:05', 'es'), '12:05 a.m.');
  });

  it('reads as Brazilian Portuguese does: the day first, on the 24-hour clock', () => {
    assert.equal(formatDay(schedule, 'pt'), '14 de junho de 2030');
    assert.equal(formatShowDay(schedule, 'pt'), 'Sex., 14 de junho de 2030');
    assert.equal(formatMonth(schedule, 'pt'), 'Junho de 2030');
    assert.equal(formatNumericDay(schedule, 'pt'), '14/06/2030');
    assert.equal(formatClock('20:00', 'pt'), '20:00');
  });

  it('has no time until one is announced', () => {
    assert.equal(formatSchedule({ localDate: '2030-06-14', localTime: null }, 'es').time, null);
  });
});

describe("a show's link", () => {
  const artist = { name: 'Wilco', slug: 'wilco' };
  const show = { id: 's1', title: null, url: null, artists: [artist] };

  it("is its artist's page when that says as much, in the page's language", () => {
    assert.equal(formatShowLink(show), '/artist/wilco');
    assert.equal(formatShowLink(show, 'es'), '/es/artist/wilco');
    assert.equal(formatShowLink({ ...show, title: 'Residency' }, 'es'), '/es/shows/s1');
  });
});
