import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mediaUploads } from '#/database/tables';

import resolvers, { type PodcastSettingsSource } from '../Settings';
import { mediaSettingsSchema } from '../validations';

const { db, query, tx } = vi.hoisted(() => {
  const query = { upsert: vi.fn() };
  const tx = {
    query: vi.fn(() => query),
    deleteMany: vi.fn(),
    createMany: vi.fn(),
  };
  return {
    db: {
      find: vi.fn(),
      query: vi.fn(() => query),
      transaction: vi.fn(async (save: (t: typeof tx) => unknown) => save(tx)),
    },
    query,
    tx,
  };
});

vi.mock('#/database/db', () => ({ default: db }));

describe('PodcastSettings.image', () => {
  const image = { id: 'image-1', type: 'image' };

  beforeEach(() => {
    vi.resetAllMocks();
    db.find.mockResolvedValue(image);
    db.query.mockReturnValue(query);
    tx.query.mockReturnValue(query);
    db.transaction.mockImplementation(async (save: (t: typeof tx) => unknown) => save(tx));
  });

  it('answers the image that Query.podcastSettings included', async () => {
    const settings = {
      id: 'podcast',
      imageId: 'image-1',
      image,
    } as unknown as PodcastSettingsSource;

    await expect(resolvers.PodcastSettings.image(settings)).resolves.toBe(image);
    expect(db.find).not.toHaveBeenCalled();
  });

  it('looks the image up when it was not included', async () => {
    const settings = { id: 'podcast', imageId: 'image-1' } as PodcastSettingsSource;

    await expect(resolvers.PodcastSettings.image(settings)).resolves.toBe(image);
    expect(db.find).toHaveBeenCalledWith(mediaUploads, 'image-1');
  });

  it('answers no image when none is set', async () => {
    const settings = { id: 'podcast', imageId: null } as PodcastSettingsSource;

    await expect(resolvers.PodcastSettings.image(settings)).resolves.toBeNull();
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

describe('settings mutations', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.query.mockReturnValue(query);
    tx.query.mockReturnValue(query);
    db.transaction.mockImplementation(async (save: (t: typeof tx) => unknown) => save(tx));
  });

  it('always saves the singleton site, media, and podcast settings documents', async () => {
    db.find.mockImplementation(async (_table, id: string) => ({ id }));

    await expect(
      resolvers.Mutation.updateSiteSettings({}, { input: { siteTitle: 'High For This' } })
    ).resolves.toEqual({ id: 'site' });
    expect(query.upsert).toHaveBeenCalledWith(
      { id: 'site', siteTitle: 'High For This' },
      { conflictTarget: ['id'], update: { siteTitle: 'High For This' } }
    );

    await expect(resolvers.Mutation.updateMediaSettings({}, { input: {} })).resolves.toEqual({
      id: 'media',
    });
    expect(query.upsert).toHaveBeenCalledWith(
      { id: 'media' },
      { conflictTarget: ['id'], update: {} }
    );

    await expect(
      resolvers.Mutation.updatePodcastSettings({}, { input: { title: 'HFT Podcast' } })
    ).resolves.toEqual({ id: 'podcast' });
    expect(query.upsert).toHaveBeenCalledWith(
      { id: 'podcast', title: 'HFT Podcast', imageId: undefined },
      { conflictTarget: ['id'], update: { title: 'HFT Podcast', imageId: undefined } }
    );
  });
});
