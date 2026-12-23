import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { storedFilesOf } from '../handler.ts';
import { tileName, tileSource, toWebp, webpBeside } from '../webpCrops.ts';

describe('webpBeside', () => {
  it('names the WebP beside an older crop, and none for one the site can send as it is', () => {
    expect(webpBeside('a-640x0.jpg')).toBe('a-640x0.webp');
    expect(webpBeside('a-300x300.JPEG')).toBe('a-300x300.webp');
    expect(webpBeside('a-640x0.png')).toBe('a-640x0.webp');
    expect(webpBeside('a-640x0.webp')).toBeNull();
    expect(webpBeside('a-640x0.avif')).toBeNull();
  });
});

describe('tiles', () => {
  it('are named for the upload, whichever crop they come from, and null for non-crop names', () => {
    expect(tileName('a-300x300.jpg')).toBe('a-220w.webp');
    expect(tileName('a-640x0.avif')).toBe('a-220w.webp');
    expect(tileName('a.jpg')).toBeNull();
    expect(tileName('a-220w.webp')).toBeNull();
  });

  it('come from the narrowest crop that is wide enough', () => {
    const crops = [{ width: 640 }, { width: 150 }, { width: 300 }];
    expect(tileSource(crops)).toEqual({ width: 300 });
    expect(tileSource([{ width: 150 }])).toBeUndefined();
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
    await expect(sharp(await toWebp(jpeg, 32)).metadata()).resolves.toMatchObject({
      width: 32,
      height: 20,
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
      'a-220w.webp',
      'cover.jpg',
    ]);
    expect(new Set(files.map(({ destination }) => destination))).toEqual(new Set(['2020/01']));
  });

  it('does not duplicate a non-crop file name when deriving the tile', () => {
    const files = storedFilesOf({
      destination: '2020/01',
      fileName: 'a.jpg',
      crops: [{ fileName: 'custom.webp' }],
    });
    expect(files.map(({ fileName }) => fileName)).toEqual(['a.jpg', 'custom.webp']);
  });
});
