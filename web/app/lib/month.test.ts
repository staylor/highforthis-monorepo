import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { addMonths, monthFrom, monthParams, weeksOf } from './month.ts';

describe('months', () => {
  it("reads a month from a URL's segments, and writes it back", () => {
    for (const [year, month] of [
      ['2030', '06'],
      ['2026', '12'],
    ]) {
      const value = monthFrom(year, month) ?? '';
      assert.equal(value, `${year}-${month}`);
      assert.deepEqual(monthParams(value), { year, month });
    }
    for (const [year, month] of [
      ['2030', '6'],
      ['2030', '00'],
      ['2030', '13'],
      ['0000', '01'],
      ['30', '06'],
      ['2030', 'june'],
    ]) {
      assert.equal(monthFrom(year, month), undefined, `${year}/${month}`);
    }
  });

  it('goes to the months around one, over the end of a year', () => {
    assert.equal(addMonths('2026-12', 1), '2027-01');
    assert.equal(addMonths('2027-01', -1), '2026-12');
  });

  it('lays a month out by week, from the day a week starts on', () => {
    // June 1, 2030 is a Saturday
    const sunday = weeksOf('2030-06', 7);
    assert.equal(sunday.length, 6);
    // Its first and last weeks go on into the months around it
    assert.deepEqual([sunday[0][0], sunday[0][6]], ['2030-05-26', '2030-06-01']);
    assert.deepEqual(
      [sunday[5][0], sunday[5][1], sunday[5][6]],
      ['2030-06-30', '2030-07-01', '2030-07-06']
    );
    const monday = weeksOf('2030-06', 1);
    assert.equal(monday.length, 5);
    assert.deepEqual(monday[0].slice(5), ['2030-06-01', '2030-06-02']);
    // Every day once, with a leap year's 29th
    const leap = weeksOf('2028-02', 7).flat();
    assert.equal(leap.filter((day) => day.startsWith('2028-02')).length, 29);
    assert.equal(new Set(leap).size, leap.length);
    // Over the end of a year
    assert.deepEqual(weeksOf('2026-12', 7)[4].slice(4), ['2026-12-31', '2027-01-01', '2027-01-02']);
    // Four whole weeks, with nothing around them
    assert.equal(weeksOf('2027-02', 1).flat().length, 28);
  });

  it("leaves out a month's weeks that are over, and keeps the whole of the one it is", () => {
    // June 15, 2030 is a Saturday, the last day of a week that starts on Sunday
    assert.equal(weeksOf('2030-06', 7, '2030-06-15')[0][0], '2030-06-09');
    assert.equal(weeksOf('2030-06', 7, '2030-06-16')[0][0], '2030-06-16');
    // It's in the middle of one that starts on Monday
    assert.equal(weeksOf('2030-06', 1, '2030-06-16')[0][0], '2030-06-10');
    // The month's last day is a week of its own
    assert.equal(weeksOf('2030-06', 7, '2030-06-30').length, 1);
    // A later month has all of its weeks
    assert.deepEqual(weeksOf('2030-07', 7, '2030-06-16'), weeksOf('2030-07', 7));
  });
});
