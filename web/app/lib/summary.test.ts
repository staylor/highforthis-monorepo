import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { summarize } from './summary.ts';

describe('summarize', () => {
  it('puts text on one line', () => {
    assert.equal(summarize(' First line\n\nSecond   line\t'), 'First line Second line');
  });

  it("keeps a space that a line doesn't break at, as French has before a colon", () => {
    const noBreak = String.fromCharCode(0xa0);
    assert.equal(
      summarize(`À New York${noBreak}:\n les concerts`),
      `À New York${noBreak}: les concerts`
    );
  });

  it('is nothing when there is no text', () => {
    for (const text of [undefined, null, '', ' \n ']) {
      assert.equal(summarize(text), undefined);
    }
  });

  it('keeps a text that fits whole', () => {
    const text = 'x'.repeat(160);
    assert.equal(summarize(text), text);
  });

  it('cuts a longer text at a word, with an ellipsis where its punctuation was', () => {
    assert.equal(summarize('One, two; three four five', 12), 'One, two…');
    assert.equal(
      summarize('Bon Iver - SABLE, fABLE; Geese - Getting Killed', 30),
      'Bon Iver - SABLE, fABLE; Geese…'
    );
    const long = `${'word '.repeat(40)}end`;
    const summary = summarize(long) ?? '';
    assert.equal(summary, `${'word '.repeat(32).trim()}…`);
    assert.ok(summary.length <= 161);
  });

  it('cuts within a word when the words before it say too little', () => {
    assert.equal(summarize(`A ${'z'.repeat(40)}`, 20), `A ${'z'.repeat(18)}…`);
  });
});
