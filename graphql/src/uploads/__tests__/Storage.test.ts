import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';

import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { storeFile } from '../Storage.ts';
import mediaAdapter from '../adapter.ts';
import Audio from '../types/Audio.ts';
import Image from '../types/Image.ts';
import { watchName } from '../webpCrops.ts';

const { findMany, copy, bucketFile } = vi.hoisted(() => ({
  findMany: vi.fn(),
  copy: vi.fn(),
  bucketFile: vi.fn(),
}));

vi.mock('#/database/db.ts', () => ({ default: { findMany } }));
vi.mock('@google-cloud/storage', () => ({
  Storage: class {
    bucket() {
      return { upload: copy, file: bucketFile };
    }
  },
}));

const imageFile = (buffer: Buffer) =>
  new File([new Uint8Array(buffer)], 'cover.jpg', { type: 'image/jpeg' });

const jpeg = () =>
  sharp({ create: { width: 4, height: 4, channels: 3, background: '#000' } })
    .jpeg()
    .toBuffer();

// Made with ffmpeg: a second of a sine tone with tags, and of its test pattern at 64x48
const fixture = async (name: string, type: string) =>
  new File([await fs.readFile(new URL(`./fixtures/${name}`, import.meta.url))], name, { type });

const filesIn = async (dir: string) =>
  (await fs.readdir(dir, { recursive: true, withFileTypes: true })).filter((entry) =>
    entry.isFile()
  );

describe('storeFile', () => {
  let uploadDir: string;

  beforeEach(async () => {
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'uploads-'));
    findMany.mockReset().mockResolvedValue([{ width: 150, height: 150 }]);
    copy.mockReset().mockImplementation(async (source) => {
      await fs.access(source);
      return [{ metadata: { generation: '42' } }];
    });
    bucketFile.mockReset();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(uploadDir, { recursive: true, force: true });
  });

  it('stores a readable image with its crops', async () => {
    const stored = await storeFile(imageFile(await jpeg()), uploadDir);

    expect(stored).toMatchObject({
      width: 4,
      height: 4,
      type: 'image',
      mimeType: 'image/jpeg',
      crops: [{ width: 4, height: 4 }],
    });
    await expect(
      fs.access(path.join(uploadDir, stored.destination, stored.fileName))
    ).resolves.toBeUndefined();
  });

  // Sizes larger than the image were each made as one file, named 0x0, all at once
  it('makes each size once, in a file of its own, when the image is smaller', async () => {
    findMany.mockResolvedValue([
      { width: 640, height: null },
      { width: 1024, height: null },
      { width: null, height: 900 },
      { width: 640, height: null },
    ]);
    const png = await sharp({
      create: { width: 500, height: 300, channels: 3, background: '#c33' },
    })
      .png()
      .toBuffer();

    const stored = await storeFile(
      new File([new Uint8Array(png)], 'small.png', { type: 'image/png' }),
      uploadDir
    );

    const sizes = stored.crops?.map(({ fileName, width, height }) => [
      fileName.slice(fileName.lastIndexOf('-') + 1),
      width,
      height,
    ]);
    expect(sizes).toEqual([
      ['640x0.webp', 500, 300],
      ['1024x0.webp', 500, 300],
      ['0x900.webp', 500, 300],
    ]);
    // The image and its three sizes, and what the record doesn't name: its two tiles, and each size
    // as a JPEG for the watch
    const files = await filesIn(uploadDir);
    expect(files).toHaveLength(9);
    expect(files.filter(({ name }) => name.endsWith('-440w.jpg'))).toHaveLength(3);
    for (const [suffix, width, height] of [
      ['-220w.webp', 220, 132],
      ['-440w.webp', 440, 264],
    ] as const) {
      const tile = files.find(({ name }) => name.endsWith(suffix))!;
      await expect(sharp(path.join(tile.parentPath, tile.name)).metadata()).resolves.toMatchObject({
        width,
        height,
      });
    }
  });

  it('turns down a file that is not an image, and removes what it wrote', async () => {
    await expect(storeFile(imageFile(Buffer.from('not an image')), uploadDir)).rejects.toThrow(
      'not an image that can be read'
    );
    const written = await fs.readdir(uploadDir, { recursive: true, withFileTypes: true });
    expect(written.filter((entry) => entry.isFile())).toEqual([]);
  });

  it('rejects when a crop fails', async () => {
    vi.spyOn(Image.prototype, 'handleCrop').mockRejectedValue(new Error('crop failed'));

    await expect(storeFile(imageFile(await jpeg()), uploadDir)).rejects.toThrow('crop failed');
  });

  // Phones save photos sideways, with EXIF saying which way is up
  it('stores a sideways photo the right way up, without its metadata', async () => {
    findMany.mockResolvedValue([{ width: 100, height: null }]);
    const photo = await sharp({
      create: { width: 400, height: 200, channels: 3, background: '#c33' },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const stored = await storeFile(imageFile(photo), uploadDir);

    expect(stored).toMatchObject({ width: 200, height: 400, crops: [{ width: 100, height: 200 }] });
    const folder = path.join(uploadDir, stored.destination);
    const saved = await sharp(path.join(folder, stored.fileName)).metadata();
    expect(saved).toMatchObject({ width: 200, height: 400 });
    expect(saved.orientation).toBeUndefined();
    expect(saved.exif).toBeUndefined();
    await expect(
      sharp(path.join(folder, stored.crops?.[0].fileName ?? '')).metadata()
    ).resolves.toMatchObject({ width: 100, height: 200 });
  });

  it('stores an image without metadata as it was uploaded', async () => {
    const upload = await sharp({
      create: { width: 64, height: 48, channels: 3, background: '#39c' },
    })
      .jpeg({ quality: 100 })
      .toBuffer();

    const stored = await storeFile(imageFile(upload), uploadDir);

    expect(stored).toMatchObject({ width: 64, height: 48, fileSize: upload.length });
    await expect(
      fs.readFile(path.join(uploadDir, stored.destination, stored.fileName))
    ).resolves.toEqual(upload);
  });

  it('keeps every frame of an animated GIF, in the image and in its crops', async () => {
    findMany.mockResolvedValue([{ width: 30, height: 30 }]);
    const frames = await Promise.all(
      ['#f00', '#0f0', '#00f'].map((background) =>
        sharp({ create: { width: 60, height: 40, channels: 3, background } })
          .png()
          .toBuffer()
      )
    );
    const gif = await sharp(frames, { join: { animated: true } })
      .gif()
      .toBuffer();

    const stored = await storeFile(
      new File([new Uint8Array(gif)], 'dance.gif', { type: 'image/gif' }),
      uploadDir
    );

    expect(stored).toMatchObject({ width: 60, height: 40, crops: [{ width: 30, height: 30 }] });
    const folder = path.join(uploadDir, stored.destination);
    await expect(fs.readFile(path.join(folder, stored.fileName))).resolves.toEqual(gif);
    await expect(
      sharp(path.join(folder, stored.crops?.[0].fileName ?? '')).metadata()
    ).resolves.toMatchObject({ format: 'webp', pages: 3, width: 30, height: 30 });
  });

  it('keeps the original in its decoded format and encodes crops as WebP (or AVIF for AVIF)', async () => {
    const upload = await jpeg();
    const stored = await storeFile(
      new File([new Uint8Array(upload)], 'picture.png', { type: 'image/png' }),
      uploadDir
    );
    expect(stored.mimeType).toBe('image/jpeg');
    expect(path.extname(stored.fileName)).toBe('.jpg');
    expect(
      (await sharp(path.join(uploadDir, stored.destination, stored.fileName)).metadata()).format
    ).toBe('jpeg');
    for (const crop of stored.crops ?? []) {
      expect(path.extname(crop.fileName)).toBe('.webp');
      expect(
        (await sharp(path.join(uploadDir, stored.destination, crop.fileName)).metadata()).format
      ).toBe('webp');
    }

    const avif = await sharp({
      create: { width: 64, height: 48, channels: 3, background: '#39c' },
    })
      .avif()
      .toBuffer();
    const storedAvif = await storeFile(
      new File([new Uint8Array(avif)], 'picture.avif', { type: 'image/avif' }),
      uploadDir
    );
    expect(storedAvif.mimeType).toBe('image/avif');
    expect(path.extname(storedAvif.fileName)).toBe('.avif');
    for (const crop of storedAvif.crops ?? []) {
      expect(path.extname(crop.fileName)).toBe('.avif');
    }
  });

  it.each([{ crops: [] }, { crops: [{ width: 150, height: 150 }] }])(
    'turns down a truncated image with crops $crops',
    async ({ crops }) => {
      findMany.mockResolvedValue(crops);
      const photo = await sharp({
        create: {
          width: 800,
          height: 600,
          channels: 3,
          background: '#000',
          noise: { type: 'gaussian', mean: 128, sigma: 30 },
        },
      })
        .jpeg()
        .toBuffer();

      await expect(
        storeFile(imageFile(photo.subarray(0, photo.length / 2)), uploadDir)
      ).rejects.toThrow('not an image that can be read');
      await expect(filesIn(uploadDir)).resolves.toEqual([]);
    }
  );

  it("reads an audio file's title and length, and stores its cover the right way up", async () => {
    const stored = await storeFile(await fixture('tone.mp3', 'audio/mpeg'), uploadDir);

    expect(findMany).not.toHaveBeenCalled();
    expect(stored).toMatchObject({
      type: 'audio',
      title: 'Test Tone',
      images: [
        { fileName: expect.stringMatching(/^[0-9a-f]{16}-cover-0\.jpg$/), width: 64, height: 64 },
      ],
    });
    expect(stored.duration).toBeCloseTo(1.04, 1);
    await expect(
      fs.access(path.join(uploadDir, stored.destination, stored.images?.[0].fileName ?? ''))
    ).resolves.toBeUndefined();
  });

  it('rotates an embedded audio cover with EXIF orientation right-way-up', async () => {
    const sideways = await sharp({
      create: { width: 20, height: 10, channels: 3, background: { r: 20, g: 40, b: 80 } },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const audio = new Audio(uploadDir);
    await audio.setFileProps(new File([''], 'song.mp3', { type: 'audio/mpeg' }));

    const [cover] = await audio.extractCovers([
      { format: 'image/jpeg', data: new Uint8Array(sideways) },
    ]);

    expect(cover).toMatchObject({ width: 10, height: 20 });
  });

  // save() swallowed the error, and its cleanup never saw the covers written before it
  it("removes the covers already written when a later embedded cover can't be read", async () => {
    const audio = new Audio(uploadDir);
    await audio.setFileProps(new File([''], 'song.mp3', { type: 'audio/mpeg' }));

    await expect(
      audio.extractCovers([
        { format: 'image/jpeg', data: new Uint8Array(await jpeg()) },
        { format: 'image/jpeg', data: new Uint8Array(Buffer.from('not an image')) },
      ])
    ).rejects.toThrow(/unsupported image format/i);

    // The bad cover fails first, while the good one is still being written, so a leaked file
    // shows up only after the error: give it time to
    await new Promise((resolve) => setTimeout(resolve, 250));
    await expect(filesIn(uploadDir)).resolves.toEqual([]);
  });

  it('reads the tags of an Ogg file', async () => {
    const stored = await storeFile(await fixture('tone.ogg', 'audio/ogg'), uploadDir);

    expect(stored).toMatchObject({
      type: 'audio',
      title: 'Test Tone',
      duration: 1,
    });
  });

  it.each([
    ['clip.mp4', 'video/mp4'],
    ['clip.webm', 'video/webm'],
  ])("reads a video's size and length from %s", async (name, type) => {
    const stored = await storeFile(await fixture(name, type), uploadDir);

    expect(findMany).not.toHaveBeenCalled();
    expect(stored).toMatchObject({ type: 'video', width: 64, height: 48, duration: 1 });
  });

  it('records the standard MIME type for an MP3 browser alias', async () => {
    const stored = await storeFile(await fixture('tone.mp3', 'audio/mp3'), uploadDir);
    expect(stored).toMatchObject({ type: 'audio', mimeType: 'audio/mpeg' });
    expect(path.extname(stored.fileName)).toBe('.mp3');
  });

  it('accepts an audio-only MP4 with a generic container brand and a browser MIME alias', async () => {
    const stored = await storeFile(await fixture('audio-only.mp4', 'audio/x-m4a'), uploadDir);
    expect(stored.mimeType).toBe('audio/mp4');
    expect(path.extname(stored.fileName)).toBe('.m4a');
  });

  // An .mp4 can lead with M4V's or 3GPP's brand, and a .mov with MP4's, as an .mp4 can QuickTime's
  it.each([
    ['M4V ', 'video/mp4', '.mp4'],
    ['3gp4', 'video/mp4', '.mp4'],
    ['isom', 'video/quicktime', '.mov'],
    ['qt  ', 'video/mp4', '.mp4'],
  ])('accepts a video that leads with the %s brand as %s', async (brand, type, extension) => {
    const bytes = await fs.readFile(new URL('./fixtures/clip.mp4', import.meta.url));
    expect(bytes.toString('latin1', 4, 8)).toBe('ftyp');
    bytes.write(brand, 8, 'latin1');

    const stored = await storeFile(new File([new Uint8Array(bytes)], 'clip', { type }), uploadDir);

    expect(stored).toMatchObject({ type: 'video', mimeType: type, width: 64, height: 48 });
    expect(path.extname(stored.fileName)).toBe(extension);
  });

  // As after a tag that's a little longer than it says it is
  it('accepts an MP3 whose first frame starts a few bytes after its tag ends', async () => {
    const bytes = await fs.readFile(new URL('./fixtures/tone.mp3', import.meta.url));
    expect(bytes.toString('latin1', 0, 3)).toBe('ID3');
    // The tag's length is four 7-bit bytes, and doesn't count its 10-byte header
    const tagEnd = 10 + bytes.subarray(6, 10).reduce((size, byte) => size * 128 + byte, 0);
    const shifted = Buffer.concat([
      bytes.subarray(0, tagEnd),
      Buffer.alloc(4),
      bytes.subarray(tagEnd),
    ]);

    const stored = await storeFile(
      new File([new Uint8Array(shifted)], 'episode.mp3', { type: 'audio/mpeg' }),
      uploadDir
    );

    expect(stored).toMatchObject({ type: 'audio', mimeType: 'audio/mpeg', title: 'Test Tone' });
  });

  it.each([
    ['tone.mp3', 'video/mp4'],
    ['audio-only.mp4', 'video/mp4'],
    ['clip.mp4', 'audio/mp4'],
    ['tone.mp3', 'audio/x-wav'],
    ['clip.webm', 'video/mp4'],
  ])('rejects %s when its content does not match %s', async (name, type) => {
    await expect(storeFile(await fixture(name, type), uploadDir)).rejects.toMatchObject({
      status: 415,
    });
    await expect(filesIn(uploadDir)).resolves.toEqual([]);
  });

  it('turns down audio and video that cannot be read, and removes what it wrote', async () => {
    await expect(
      storeFile(new File(['not audio'], 'song.mp3', { type: 'audio/mpeg' }), uploadDir)
    ).rejects.toThrow('not audio that can be read');
    await expect(
      storeFile(new File(['not video'], 'clip.mp4', { type: 'video/mp4' }), uploadDir)
    ).rejects.toThrow('not video that can be read');
    await expect(filesIn(uploadDir)).resolves.toEqual([]);
  });

  // A fault of the server's, which a 415 would blame on the upload and keep out of the log
  it('rejects with the error itself when a file cannot be read for a reason other than its content', async () => {
    const fault = new Error('EIO: i/o error, read');
    vi.doMock('file-type', () => ({ fileTypeFromFile: () => Promise.reject(fault) }));
    try {
      await expect(storeFile(await fixture('tone.mp3', 'audio/mpeg'), uploadDir)).rejects.toBe(
        fault
      );
      await expect(storeFile(await fixture('clip.mp4', 'video/mp4'), uploadDir)).rejects.toBe(
        fault
      );
      await expect(filesIn(uploadDir)).resolves.toEqual([]);
    } finally {
      vi.doUnmock('file-type');
    }
  });

  it('copies an image and its crops to the bucket, then removes them from the upload folder', async () => {
    const stored = await storeFile(imageFile(await jpeg()), uploadDir, mediaAdapter(uploadDir));

    const [crop] = stored.crops!;
    const names = [stored.fileName, crop.fileName, watchName(crop.fileName)!];
    expect(copy.mock.calls.map(([, options]) => options)).toEqual(
      names.map((name) => ({
        destination: path.posix.join(stored.destination, name),
        metadata: { cacheControl: 'public, max-age=31536000, immutable' },
        preconditionOpts: { ifGenerationMatch: 0 },
      }))
    );
    expect(bucketFile).not.toHaveBeenCalled();
    await expect(filesIn(uploadDir)).resolves.toEqual([]);
  });

  it('waits for a late crop copy and removes the generations it wrote when the original fails', async () => {
    const error = new Error('bucket unavailable');
    const remove = vi.fn();
    bucketFile.mockReturnValue({ delete: remove });
    copy.mockRejectedValueOnce(error).mockImplementationOnce(async (source) => {
      await setImmediate();
      await fs.access(source);
      return [{ metadata: { generation: '43' } }];
    });

    await expect(
      storeFile(imageFile(await jpeg()), uploadDir, mediaAdapter(uploadDir))
    ).rejects.toBe(error);

    const [, [, crop], [, watch]] = copy.mock.calls;
    expect(bucketFile.mock.calls).toEqual([
      [crop.destination, { generation: '43' }],
      [watch.destination, { generation: '42' }],
    ]);
    expect(remove.mock.calls).toEqual([[{ ignoreNotFound: true }], [{ ignoreNotFound: true }]]);
    await expect(filesIn(uploadDir)).resolves.toEqual([]);
  });

  it.each(['image/jpeg', 'audio/mpeg', 'video/mp4'])(
    'rejects when a %s file has nowhere to be written',
    async (type) => {
      // A folder can't be made inside a file
      const blocked = path.join(uploadDir, 'blocked');
      await fs.writeFile(blocked, '');

      await expect(
        storeFile(new File(['contents'], 'upload', { type }), blocked, mediaAdapter(blocked))
      ).rejects.toThrow(/ENOTDIR|EEXIST/);
    }
  );
});
