import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { storedFilesOf } from '../handler.ts';
import { tileName, tilesOf, toWatchJpeg, toWebp, watchName, webpBeside } from '../webpCrops.ts';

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
    expect(tileName('a-300x300.jpg', 220)).toBe('a-220w.webp');
    expect(tileName('a-640x0.avif', 440)).toBe('a-440w.webp');
    expect(tileName('a.jpg', 220)).toBeNull();
    expect(tileName('a-220w.webp', 220)).toBeNull();
  });

  it('come from the narrowest crop that is wide enough', () => {
    const [large, small, medium] = [640, 150, 300].map((width) => ({
      fileName: `a-${width}x0.jpg`,
      width,
    }));
    expect(tilesOf([large, small, medium])).toEqual([
      { crop: medium, name: 'a-220w.webp', width: 220 },
      { crop: large, name: 'a-440w.webp', width: 440 },
    ]);
    expect(tilesOf([small, medium])).toEqual([{ crop: medium, name: 'a-220w.webp', width: 220 }]);
    expect(tilesOf([small])).toEqual([]);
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

describe("the watch's JPEG", () => {
  it("is named for the crop, when that's one it can't show", () => {
    expect(watchName('a-640x0.webp')).toBe('a-640x0-440w.jpg');
    expect(watchName('a-300x300.AVIF')).toBe('a-300x300-440w.jpg');
    expect(watchName('a-640x0.jpg')).toBeNull();
  });

  it("is an animation's first frame, no wider than the watch shows", async () => {
    const frames = ['#f00', '#00f'].map((background) =>
      sharp({ create: { width: 600, height: 300, channels: 3, background } })
        .png()
        .toBuffer()
    );
    const crop = await sharp(await Promise.all(frames), { join: { animated: true } })
      .webp()
      .toBuffer();
    const jpeg = sharp(await toWatchJpeg(crop));
    await expect(jpeg.metadata()).resolves.toMatchObject({
      format: 'jpeg',
      width: 440,
      height: 220,
    });
    const { dominant } = await jpeg.stats();
    expect(dominant.r).toBeGreaterThan(200);
    expect(dominant.b).toBeLessThan(50);
  });
});

describe('storedFilesOf', () => {
  it('has what is made from the crops, so it is deleted with its upload', () => {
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
      'a-440w.webp',
      'a-300x300-440w.jpg',
      'cover.jpg',
    ]);
    expect(new Set(files.map(({ destination }) => destination))).toEqual(new Set(['2020/01']));
  });

  it('does not duplicate a non-crop file name when deriving the tiles', () => {
    const files = storedFilesOf({
      destination: '2020/01',
      fileName: 'a.jpg',
      crops: [{ fileName: 'custom.webp' }],
    });
    expect(files.map(({ fileName }) => fileName)).toEqual([
      'a.jpg',
      'custom.webp',
      'custom-440w.jpg',
    ]);
  });

  it("has the watch's JPEG of an image that has no crops", () => {
    const files = storedFilesOf({ destination: '2020/01', fileName: 'a.webp', crops: [] });
    expect(files.map(({ fileName }) => fileName)).toEqual(['a.webp', 'a-440w.jpg']);
  });
});
