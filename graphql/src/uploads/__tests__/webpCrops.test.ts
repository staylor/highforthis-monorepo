import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { storedFilesOf } from '../handler.ts';
import { toWebp, webpBeside } from '../webpCrops.ts';

describe('webpBeside', () => {
  it('names the WebP beside an older crop, and none for one the site can send as it is', () => {
    expect(webpBeside('a-640x0.jpg')).toBe('a-640x0.webp');
    expect(webpBeside('a-300x300.JPEG')).toBe('a-300x300.webp');
    expect(webpBeside('a-640x0.png')).toBe('a-640x0.webp');
    expect(webpBeside('a-640x0.webp')).toBeNull();
    expect(webpBeside('a-640x0.avif')).toBeNull();
  });
});

describe('toWebp', () => {
  it("keeps a crop's size", async () => {
    const jpeg = await sharp({
      create: { width: 64, height: 40, channels: 3, background: '#c20070' },
    })
      .jpeg()
      .toBuffer();
    await expect(sharp(await toWebp(jpeg)).metadata()).resolves.toMatchObject({
      format: 'webp',
      width: 64,
      height: 40,
    });
  });
});

describe('storedFilesOf', () => {
  it('has the WebP beside an older crop, so it is deleted with its upload', () => {
    const files = storedFilesOf({
      destination: '2020/01',
      fileName: 'a.jpg',
      crops: [{ fileName: 'a-640x0.jpg' }, { fileName: 'a-300x300.webp' }],
      images: [{ fileName: 'cover.jpg' }],
    });
    expect(files.map(({ fileName }) => fileName)).toEqual([
      'a.jpg',
      'a-640x0.jpg',
      'a-640x0.webp',
      'a-300x300.webp',
      'cover.jpg',
    ]);
    expect(new Set(files.map(({ destination }) => destination))).toEqual(new Set(['2020/01']));
  });
});
