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
    assert.deepEqual(sunday[0], [...Array.from({ length: 6 }, () => undefined), '2030-06-01']);
    assert.deepEqual(sunday[5].slice(0, 2), ['2030-06-30', undefined]);
    const monday = weeksOf('2030-06', 1);
    assert.equal(monday.length, 5);
    assert.deepEqual(monday[0].slice(5), ['2030-06-01', '2030-06-02']);
    // Every day once, with a leap year's 29th
    assert.equal(weeksOf('2028-02', 7).flat().filter(Boolean).length, 29);
    // Four whole weeks, with nothing around them
    assert.equal(weeksOf('2027-02', 1).flat().length, 28);
  });
});
