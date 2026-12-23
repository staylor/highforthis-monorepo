import { readdirSync, readFileSync } from 'node:fs';

import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';
import sharp from 'sharp';

import { CARDS_DIR, shareCards } from './share-cards.ts';

const pixels = (png: Uint8Array) => sharp(png).removeAlpha().raw().toBuffer();

describe('the share cards in public/og', () => {
  it('are one for each section in each language, and no others', () => {
    const files = readdirSync(CARDS_DIR, { recursive: true, encoding: 'utf8' });
    assert.deepEqual(
      files.filter((file) => file.endsWith('.png')).toSorted(),
      shareCards.map(({ path }) => path).toSorted(),
      'run pnpm share-cards, and commit what it draws'
    );
  });

  it('say what the catalog does now, in the design they have now', async () => {
    const stale = await Promise.all(
      shareCards.map(async ({ path, draw }) => {
        const [saved, drawn] = await Promise.all([
          pixels(readFileSync(`${CARDS_DIR}/${path}`)),
          draw().then(pixels),
        ]);
        // Another kind of processor can round a color differently, by a step or two
        const same =
          saved.length === drawn.length &&
          saved.every((value, index) => Math.abs(value - drawn[index]) <= 8);
        return same ? [] : [path];
      })
    );
    assert.deepEqual(stale.flat(), [], 'run pnpm share-cards, and commit what it draws');
  });
});
