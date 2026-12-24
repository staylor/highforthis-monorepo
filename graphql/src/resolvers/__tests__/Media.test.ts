import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import env from '#/env.ts';

import resolvers from '../Media.ts';

const db = vi.hoisted(() => ({ deleteMany: vi.fn(), findMany: vi.fn() }));
const remove = vi.hoisted(() => vi.fn());

vi.mock('#/database/db.ts', () => ({ default: db }));
vi.mock('#/uploads/adapter.ts', () => ({ default: () => ({ remove }) }));

const image = {
  id: 'media-1',
  destination: '2026/12',
  fileName: 'cover.jpg',
  crops: [{ fileName: 'cover-150x150.jpg' }],
};

const removeMedia = () => resolvers.Mutation.removeMediaUpload({}, { ids: [image.id] });

describe('removeMediaUpload', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.findMany.mockResolvedValue([image]);
  });

  afterEach(() => {
    env.GCS_DELETE_REMOVED_MEDIA = false;
  });

  // A database loaded from a production snapshot has rows for files the live site still serves
  it("deletes the rows and leaves the bucket's files alone unless the setting is on", async () => {
    await expect(removeMedia()).resolves.toBeTruthy();

    expect(db.deleteMany).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it('deletes the files of the rows it deleted, crops included, where the setting is on', async () => {
    env.GCS_DELETE_REMOVED_MEDIA = true;

    await expect(removeMedia()).resolves.toBeTruthy();

    expect(remove).toHaveBeenCalledWith([
      { destination: '2026/12', fileName: 'cover.jpg' },
      { destination: '2026/12', fileName: 'cover-150x150.jpg' },
      { destination: '2026/12', fileName: 'cover-150x150.webp' },
      { destination: '2026/12', fileName: 'cover-220w.webp' },
      { destination: '2026/12', fileName: 'cover-440w.webp' },
    ]);
    expect(db.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      remove.mock.invocationCallOrder[0]
    );
  });
});
