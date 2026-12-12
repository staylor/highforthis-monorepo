import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mediaCropSettings, mediaUploads } from '#/database/tables.ts';

import resolvers, { type PodcastSettingsSource } from '../Settings.ts';
import { mediaSettingsSchema } from '../validations.ts';

const db = vi.hoisted(() => ({
  find: vi.fn(),
  findMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('#/database/db.ts', () => ({ default: db }));

describe('PodcastSettings.image', () => {
  const image = { id: 'image-1', type: 'image' };

  beforeEach(() => {
    vi.resetAllMocks();
    db.find.mockResolvedValue(image);
  });

  it('answers the image that Query.podcastSettings included', async () => {
    const settings = {
      imageId: 'image-1',
      image,
    } as unknown as PodcastSettingsSource;

    await expect(resolvers.PodcastSettings.image(settings)).resolves.toBe(image);
    expect(db.find).not.toHaveBeenCalled();
  });

  it('looks the image up when it was not included', async () => {
    const settings = { imageId: 'image-1' } as PodcastSettingsSource;

    await expect(resolvers.PodcastSettings.image(settings)).resolves.toBe(image);
    expect(db.find).toHaveBeenCalledWith(mediaUploads, 'image-1');
  });

  it('answers no image when none is set', async () => {
    const settings = { imageId: null } as PodcastSettingsSource;

    await expect(resolvers.PodcastSettings.image(settings)).resolves.toBeNull();
  });
});

describe('media settings', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('loads all crop rows for MediaSettings.crops when not preloaded', async () => {
    const crops = [{ id: 'crop-1', name: 'thumb', width: 150, height: 150 }];
    db.findMany.mockResolvedValue(crops);

    await expect(resolvers.MediaSettings.crops(resolvers.Query.mediaSettings())).resolves.toBe(
      crops
    );
    expect(db.findMany).toHaveBeenCalledWith(mediaCropSettings);
  });

  it('replaces all crop rows inside a transaction on updateMediaSettings', async () => {
    const deleteAll = vi.fn().mockResolvedValue(undefined);
    const tx = {
      exec: vi.fn(),
      query: vi.fn(() => ({ delete: deleteAll })),
      createMany: vi.fn().mockResolvedValue(undefined),
    };
    db.transaction.mockImplementation(async (callback: (client: typeof tx) => Promise<void>) =>
      callback(tx)
    );

    const saved = await resolvers.Mutation.updateMediaSettings(
      {},
      { input: { crops: [{ name: 'wide', width: 1200, height: null }] } }
    );

    expect(tx.query).toHaveBeenCalledWith(mediaCropSettings);
    expect(tx.exec).toHaveBeenCalledBefore(deleteAll);
    expect(deleteAll).toHaveBeenCalledOnce();
    expect(tx.createMany).toHaveBeenCalledWith(mediaCropSettings, [
      expect.objectContaining({
        id: expect.any(String),
        name: 'wide',
        width: 1200,
        height: null,
      }),
    ]);
    await expect(resolvers.MediaSettings.crops(saved)).resolves.toEqual([
      expect.objectContaining({ name: 'wide', width: 1200, height: null }),
    ]);
    expect(db.findMany).not.toHaveBeenCalled();
  });
});

describe('media crop dimensions', () => {
  it.each([-1, 0, 1.5, 100_000_001])('rejects a dimension of %s', (size) => {
    expect(mediaSettingsSchema.safeParse({ crops: [{ name: 'thumb', width: size }] }).success).toBe(
      false
    );
    expect(
      mediaSettingsSchema.safeParse({ crops: [{ name: 'thumb', height: size }] }).success
    ).toBe(false);
  });
});
